import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';

import { apiUrl } from '@/test/msw/auth-handlers';
import { fakeBotApi } from '@/test/msw/bot-handlers';
import { server } from '@/test/msw/server';
import { freshWorkspace } from '@/test/msw/workspace-handlers';
import { renderWithIntl } from '@/test/render';

import { BotStep } from './bot-step';

vi.mock('@/i18n/navigation', () => ({ useRouter: () => ({ replace: vi.fn() }) }));

function renderStep() {
  const onContinue = vi.fn(async (save?: () => Promise<unknown>) => {
    await save?.();
  });
  const setCanContinue = vi.fn();
  renderWithIntl(
    <>
      <BotStep
        workspace={{ ...freshWorkspace, onboardingStep: 3 }}
        formId="step-form"
        onContinue={onContinue}
        setCanContinue={setCanContinue}
      />
      <button type="submit" form="step-form">
        Continue
      </button>
    </>,
  );
  return { onContinue, setCanContinue };
}

describe('BotStep', () => {
  it('shows only the essentials, disables Continue while loading and enables it after', async () => {
    server.use(...fakeBotApi().handlers);
    const { setCanContinue } = renderStep();

    expect(setCanContinue).toHaveBeenLastCalledWith(false);
    expect(await screen.findByLabelText(/Bot name/)).toHaveValue('Smile Assistant');
    await waitFor(() => {
      expect(setCanContinue).toHaveBeenLastCalledWith(true);
    });
    expect(screen.getByRole('region', { name: 'Live preview' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Add a domain')).not.toBeInTheDocument();
  });

  it('saves only the step fields on Continue, then lets the wizard move on', async () => {
    const api = fakeBotApi();
    server.use(...api.handlers);
    const { onContinue } = renderStep();
    const user = userEvent.setup();

    await user.clear(await screen.findByLabelText(/Bot name/));
    await user.type(screen.getByLabelText(/Bot name/), 'Helper');
    await user.click(screen.getByRole('radio', { name: 'Pink' }));
    await user.click(screen.getByRole('button', { name: 'Continue' }));

    await waitFor(() => {
      expect(api.patches).toHaveLength(1);
    });
    expect(onContinue).toHaveBeenCalledTimes(1);
    expect(api.patches[0]).toEqual({
      name: 'Helper',
      welcomeMessage: 'أهلًا بيك!\nHi! Ask me about prices.',
      color: '#BE185D',
      suggestedQuestions: ['What are your opening hours?'],
    });
    expect(api.state.name).toBe('Helper');
  });

  it('does not continue while the form is invalid', async () => {
    const api = fakeBotApi();
    server.use(...api.handlers);
    const { onContinue } = renderStep();
    const user = userEvent.setup();

    await user.clear(await screen.findByLabelText(/Bot name/));
    await user.click(screen.getByRole('button', { name: 'Continue' }));

    expect(screen.getByText('Enter at least 2 characters.')).toBeInTheDocument();
    expect(onContinue).not.toHaveBeenCalled();
    expect(api.patches).toHaveLength(0);
  });

  it('shows an error with retry when the bot cannot be loaded', async () => {
    let calls = 0;
    server.use(
      http.get(apiUrl('/bot'), () => {
        calls += 1;
        return calls === 1
          ? HttpResponse.json(
              { error: { code: 'X', message: 'x', requestId: 'r' } },
              { status: 500 },
            )
          : HttpResponse.json(fakeBotApi().state);
      }),
    );
    renderStep();
    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByLabelText(/Bot name/)).toBeInTheDocument();
  });
});
