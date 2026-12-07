import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { apiError, apiUrl, authHandlers } from '@/test/msw/auth-handlers';
import { fakeBotApi } from '@/test/msw/bot-handlers';
import { fakeDocumentsApi } from '@/test/msw/documents-handlers';
import { server } from '@/test/msw/server';
import { fakeWorkspaceApi, freshWorkspace } from '@/test/msw/workspace-handlers';
import { renderWithIntl } from '@/test/render';

import { OnboardingWizard } from './onboarding-wizard';

const replace = vi.fn();
vi.mock('@/i18n/navigation', () => ({
  useRouter: () => ({ replace }),
  usePathname: () => '/onboarding',
  Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ replace }),
}));

const COPY = {
  en: {
    business: 'Tell us about your business',
    documents: 'Upload your first documents',
    install: 'Install on your website',
    name: 'Company name',
    website: 'Website',
    language: 'Default answer language',
    back: 'Back',
    next: 'Continue',
    finish: 'Go to dashboard',
    tooShort: 'Enter at least 2 characters.',
    badSite: 'Enter a valid domain, for example smilecare.example.',
  },
  ar: {
    business: 'حدّثنا عن نشاطك التجاري',
    documents: 'ارفع مستنداتك الأولى',
    install: 'ثبّته على موقعك',
    name: 'اسم الشركة',
    website: 'الموقع الإلكتروني',
    language: 'لغة الإجابة الافتراضية',
    back: 'رجوع',
    next: 'متابعة',
    finish: 'إنهاء',
    tooShort: 'اكتب حرفين على الأقل.',
    badSite: 'اكتب نطاقًا صحيحًا، مثل smilecare.example.',
  },
} as const;

describe('OnboardingWizard', () => {
  beforeEach(() => {
    replace.mockClear();
    server.use(...fakeDocumentsApi().handlers, ...fakeBotApi().handlers);
  });

  it('renders the step stored on the server, with the pills filled up to it', async () => {
    const api = fakeWorkspaceApi({ ...freshWorkspace, onboardingStep: 3 });
    server.use(...api.handlers);
    renderWithIntl(<OnboardingWizard />);

    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(
      'Customize your bot',
    );
    const pills = within(screen.getByRole('list', { name: 'Setup progress' })).getAllByRole(
      'listitem',
    );
    expect(pills.map((pill) => pill.dataset.reached)).toEqual(['true', 'true', 'true', 'false']);
    expect(pills[2]).toHaveAttribute('aria-current', 'step');
    expect(await screen.findByLabelText(/Bot name/)).toHaveValue('Smile Assistant');
  });

  it('prefills step 1 from the saved workspace and disables Back', async () => {
    const api = fakeWorkspaceApi({
      ...freshWorkspace,
      name: 'Smile Care',
      website: 'smilecare.example',
      defaultLanguage: 'AR',
    });
    server.use(...api.handlers);
    renderWithIntl(<OnboardingWizard />);

    expect(await screen.findByLabelText(/Company name/)).toHaveValue('Smile Care');
    expect(screen.getByLabelText('Website')).toHaveValue('smilecare.example');
    expect(screen.getByLabelText('Default answer language')).toHaveValue('AR');
    expect(screen.getByRole('button', { name: 'Back' })).toBeDisabled();
  });

  it('saves step 1 then advances to step 2, sending a normalised website', async () => {
    const api = fakeWorkspaceApi();
    server.use(...api.handlers);
    renderWithIntl(<OnboardingWizard />);
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText(/Company name/), 'Smile Care Dental Clinic');
    await user.type(screen.getByLabelText('Website'), 'https://SmileCare.example/en');
    await user.selectOptions(screen.getByLabelText('Default answer language'), 'EN');
    await user.click(screen.getByRole('button', { name: 'Continue' }));

    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(COPY.en.documents);
    expect(api.details).toEqual([
      { name: 'Smile Care Dental Clinic', website: 'smilecare.example', defaultLanguage: 'EN' },
    ]);
    expect(api.progress).toEqual([{ step: 2 }]);
    expect(api.state).toMatchObject({ name: 'Smile Care Dental Clinic', onboardingStep: 2 });
  });

  it('step 2 needs a document to continue, and Skip for now moves on without one', async () => {
    const api = fakeWorkspaceApi({ ...freshWorkspace, name: 'Smile Care', onboardingStep: 2 });
    server.use(...api.handlers);
    renderWithIntl(<OnboardingWizard />);
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Skip for now' }));
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(
      'Customize your bot',
    );
    expect(api.progress).toEqual([{ step: 3 }]);
    // Continue is enabled again on the next step.
    expect(screen.getByRole('button', { name: 'Continue' })).toBeEnabled();
  });

  it('step 2 disables Continue until a document exists', async () => {
    server.use(...fakeWorkspaceApi({ ...freshWorkspace, onboardingStep: 2 }).handlers);
    renderWithIntl(<OnboardingWizard />);

    await screen.findByRole('button', { name: 'Skip for now' });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled();
    });
  });

  it('goes back to the previous step and shows the saved data again', async () => {
    const api = fakeWorkspaceApi({ ...freshWorkspace, name: 'Smile Care', onboardingStep: 2 });
    server.use(...api.handlers);
    renderWithIntl(<OnboardingWizard />);
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Back' }));

    expect(await screen.findByLabelText(/Company name/)).toHaveValue('Smile Care');
    expect(api.progress).toEqual([{ step: 1 }]);
  });

  it('walks to the last step, finishes and opens the dashboard', async () => {
    const api = fakeWorkspaceApi({ ...freshWorkspace, onboardingStep: 3 });
    server.use(...api.handlers);
    renderWithIntl(<OnboardingWizard />);
    const user = userEvent.setup();

    await screen.findByLabelText(/Bot name/);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Continue' })).toBeEnabled();
    });
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(COPY.en.install);
    // Step 4 shows the real snippet and a way to test it before finishing.
    expect(await screen.findByText(/data-bot="bot_aaaaaaaaaaaaaaaa"/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Test in Playground' })).toHaveAttribute(
      'href',
      '/playground',
    );
    expect(screen.getByRole('button', { name: 'Back' })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'Go to dashboard' }));

    await waitFor(() => {
      expect(replace).toHaveBeenCalledWith('/dashboard');
    });
    expect(api.progress).toEqual([{ step: 4 }, { completed: true }]);
  });

  it('keeps Go to dashboard disabled until the install code has loaded', async () => {
    server.use(http.get(apiUrl('/bot'), () => apiError(500, 'INTERNAL_ERROR')));
    server.use(...fakeWorkspaceApi({ ...freshWorkspace, onboardingStep: 4 }).handlers);
    renderWithIntl(<OnboardingWizard />);

    expect(await screen.findByText('We could not load your install code.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Go to dashboard' })).toBeDisabled();
  });

  it('shows an alert and stays on the step when saving fails', async () => {
    const api = fakeWorkspaceApi();
    server.use(...api.handlers);
    server.use(http.patch(apiUrl('/workspace'), () => apiError(500, 'INTERNAL_ERROR')));
    renderWithIntl(<OnboardingWizard />);
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText(/Company name/), 'Smile Care');
    await user.click(screen.getByRole('button', { name: 'Continue' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(COPY.en.business);
    expect(api.progress).toEqual([]);
    expect(screen.getByRole('button', { name: 'Continue' })).toBeEnabled();
  });

  it('offers a retry when the setup cannot be loaded', async () => {
    server.use(http.get(apiUrl('/auth/me'), () => apiError(500, 'INTERNAL_ERROR')));
    renderWithIntl(<OnboardingWizard />);
    const user = userEvent.setup();

    expect(await screen.findByRole('alert')).toHaveTextContent('We could not load your setup.');

    const api = fakeWorkspaceApi();
    server.use(...api.handlers);
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByLabelText(/Company name/)).toBeInTheDocument();
  });

  it('logs out and leaves for the login page', async () => {
    server.use(...fakeWorkspaceApi().handlers, authHandlers.logoutOk());
    renderWithIntl(<OnboardingWizard />);
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Log out' }));

    await waitFor(() => {
      expect(replace).toHaveBeenCalledWith('/login');
    });
  });

  describe.each([
    ['en', COPY.en],
    ['ar', COPY.ar],
  ] as const)('step 1 validation (%s)', (locale, copy) => {
    it('shows translated messages for a short name and an invalid website', async () => {
      const api = fakeWorkspaceApi();
      server.use(...api.handlers);
      renderWithIntl(<OnboardingWizard />, locale);
      const user = userEvent.setup();

      await user.type(await screen.findByLabelText(copy.name, { exact: false }), 'A');
      await user.type(screen.getByLabelText(copy.website), 'not a domain');
      await user.click(screen.getByRole('button', { name: copy.next }));

      expect(await screen.findByText(copy.tooShort)).toBeInTheDocument();
      expect(screen.getByText(copy.badSite)).toBeInTheDocument();
      expect(api.details).toEqual([]);
    });
  });

  it('mirrors the footer in RTL: Back first, Continue last, in DOM order (CSS flips them)', async () => {
    server.use(...fakeWorkspaceApi({ ...freshWorkspace, onboardingStep: 2 }).handlers);
    renderWithIntl(<OnboardingWizard />, 'ar');

    const back = await screen.findByRole('button', { name: COPY.ar.back });
    const next = screen.getByRole('button', { name: COPY.ar.next });

    // Same flex row as in English: DOM order is Back then Continue; under dir="rtl" the browser
    // lays that row out right-to-left, so Back sits at the start (right) and Continue at the end.
    expect(back.compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(back.parentElement).toBe(next.parentElement);
    expect(back.parentElement?.className).toMatch(/justify-between/);
    expect(back.parentElement?.className).not.toMatch(/\b(?:left|right|ml|mr|pl|pr)-/);
  });
});
