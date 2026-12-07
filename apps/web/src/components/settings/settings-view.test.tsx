import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { apiError, apiUrl } from '@/test/msw/auth-handlers';
import { server } from '@/test/msw/server';
import { fakeWorkspaceApi, freshWorkspace } from '@/test/msw/workspace-handlers';
import { renderWithIntl } from '@/test/render';
import type { Workspace } from '@docubot/shared';

import { SettingsView } from './settings-view';

const replace = vi.fn();
const refresh = vi.fn();
vi.mock('@/i18n/navigation', () => ({ useRouter: () => ({ replace }) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));

const named: Workspace = {
  ...freshWorkspace,
  name: 'Smile Care Dental Clinic',
  onboardingStep: 4,
  onboardingCompletedAt: '2026-12-01T10:00:00.000Z',
};

async function renderLoaded(locale: 'en' | 'ar' = 'en', workspace: Workspace = named) {
  const api = fakeWorkspaceApi(workspace);
  server.use(...api.handlers);
  renderWithIntl(<SettingsView />, locale, { toasts: true });
  await screen.findByRole('heading', { name: locale === 'en' ? 'Workspace' : 'مساحة العمل' });
  return api;
}

describe('SettingsView — workspace card', () => {
  beforeEach(() => {
    replace.mockClear();
    refresh.mockClear();
  });

  it('shows a skeleton first, then the three cards from the screenshot', async () => {
    const api = fakeWorkspaceApi(named);
    server.use(...api.handlers);
    renderWithIntl(<SettingsView />, 'en', { toasts: true });

    expect(screen.getByRole('status', { name: 'Loading settings' })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { level: 2, name: 'Workspace' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Account' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Delete workspace' })).toBeInTheDocument();
    expect(screen.getByLabelText('Company name')).toHaveValue('Smile Care Dental Clinic');
    expect(screen.getByLabelText('Answer language')).toHaveValue('AUTO');
    expect(screen.getByLabelText("When the bot can't answer")).toHaveValue('ASK_EMAIL');
    expect(screen.getByLabelText('Email')).toHaveAttribute('readonly');
    expect(screen.getByLabelText('Email')).toHaveValue('mona@clinic.example');
  });

  it('offers the two fallback behaviours of the design', async () => {
    await renderLoaded();
    const select = screen.getByLabelText("When the bot can't answer");
    expect(
      within(select)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(["Say so and ask for the visitor's email", 'Say so only']);
  });

  it('keeps Save disabled until something changes, saves the diff, toasts and refreshes the shell', async () => {
    const api = await renderLoaded();
    const user = userEvent.setup();
    const save = screen.getByRole('button', { name: 'Save changes' });
    expect(save).toBeDisabled();

    await user.selectOptions(screen.getByLabelText("When the bot can't answer"), 'SAY_ONLY');
    await user.clear(screen.getByLabelText('Company name'));
    await user.type(screen.getByLabelText('Company name'), 'Smile Care Plus');
    expect(save).toBeEnabled();
    await user.click(save);

    expect(await screen.findByText('Settings saved.')).toBeInTheDocument();
    expect(api.details).toEqual([
      { name: 'Smile Care Plus', defaultLanguage: 'AUTO', fallbackMode: 'SAY_ONLY' },
    ]);
    expect(api.state.fallbackMode).toBe('SAY_ONLY');
    expect(refresh).toHaveBeenCalledTimes(1);
    await waitFor(() => {
      expect(save).toBeDisabled();
    });
  });

  it('becomes clean again when the edit is reverted by hand', async () => {
    await renderLoaded();
    const user = userEvent.setup();
    await user.selectOptions(screen.getByLabelText('Answer language'), 'AR');
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeEnabled();
    await user.selectOptions(screen.getByLabelText('Answer language'), 'AUTO');
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled();
  });

  it('validates the company name in English and Arabic without calling the API', async () => {
    const api = await renderLoaded();
    const user = userEvent.setup();
    await user.clear(screen.getByLabelText('Company name'));
    await user.type(screen.getByLabelText('Company name'), 'A');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Enter at least 2 characters.')).toBeInTheDocument();
    expect(api.details).toEqual([]);
  });

  it('validates in Arabic too', async () => {
    const api = await renderLoaded('ar');
    const user = userEvent.setup();
    await user.clear(screen.getByLabelText('اسم الشركة'));
    await user.type(screen.getByLabelText('اسم الشركة'), 'ا');
    await user.click(screen.getByRole('button', { name: 'حفظ التغييرات' }));
    expect(await screen.findByText('اكتب حرفين على الأقل.')).toBeInTheDocument();
    expect(api.details).toEqual([]);
  });

  it('shows an error toast and keeps the edit when saving fails', async () => {
    await renderLoaded();
    server.use(http.patch(apiUrl('/workspace'), () => apiError(500, 'INTERNAL_ERROR')));
    const user = userEvent.setup();
    await user.selectOptions(screen.getByLabelText('Answer language'), 'EN');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(
      await screen.findByText("We couldn't save your settings. Please try again."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Answer language')).toHaveValue('EN');
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeEnabled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it('renders the Arabic copy', async () => {
    await renderLoaded('ar');
    expect(screen.getByRole('heading', { level: 1, name: 'الإعدادات' })).toBeInTheDocument();
    expect(screen.getByLabelText('عندما لا يستطيع البوت الإجابة')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'تغيير كلمة المرور' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'حذف مساحة العمل' })).toBeInTheDocument();
  });

  it('shows an error state with retry when loading fails', async () => {
    let calls = 0;
    const api = fakeWorkspaceApi(named);
    server.use(
      http.get(apiUrl('/workspace'), () => {
        calls += 1;
        return calls === 1 ? apiError(500, 'INTERNAL_ERROR') : HttpResponse.json(api.state);
      }),
      ...api.handlers.slice(0, 1),
    );
    renderWithIntl(<SettingsView />, 'en', { toasts: true });

    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByLabelText('Company name')).toHaveValue('Smile Care Dental Clinic');
  });
});
