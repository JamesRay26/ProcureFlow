// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider, useTheme } from 'next-themes';

// Components are isolated from the server: the router and Server Actions are mocked.
const refresh = vi.hoisted(() => vi.fn());
const allocate = vi.hoisted(() => vi.fn());
const decide = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }));
vi.mock('@/app/actions', () => ({ allocateInventoryForClient: allocate, decideRequestForClient: decide }));

import AllocateStockForm from '@/app/_components/AllocateStockForm';
import PasswordRecoveryForm from '@/app/_components/PasswordRecoveryForm';
import ReadOnlyBadge from '@/app/_components/ReadOnlyBadge';
import ErrorBoundary from '@/app/dashboard/error';
import ApprovalsClient, { type ApprovalRequestItem } from '@/app/dashboard/approvals/ApprovalsClient';

const items = [{ id: 'item-1', name: 'Office chair', stock: 12 }];
const request: ApprovalRequestItem = {
  id: 'request-1', shortId: '#REQ1', title: 'Office chair', requester: 'Sam Staff', time: 'just now', priority: 'High', status: 'PENDING',
  price: '₱500', desc: 'FUR-1', qty: 5, requesterRole: 'Warehouse Staff', email: 'sam@example.com', justification: 'Low stock', initials: 'SS',
  isOwn: false, stock: 10, maxStock: 100, threshold: 5, warehouse: 'Main Warehouse',
};
const allocateFive = () => {
  fireEvent.change(screen.getByLabelText('Allocation quantity'), { target: { value: '5' } });
  fireEvent.submit(screen.getByLabelText('Allocation quantity').closest('form')!);
};

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn() }));
});
afterEach(() => { cleanup(); vi.resetAllMocks(); vi.unstubAllGlobals(); });

describe('AllocateStockForm', () => {
  it('renders its props and reports a successful allocation', async () => {
    allocate.mockResolvedValue({ ok: true, data: { allocationId: 'abcdef12-0000' } });
    render(<AllocateStockForm items={items} />);
    expect(screen.getByRole('option').textContent).toBe('Office chair (12 available)');
    allocateFive();
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Reference ABCDEF12'));
    expect(allocate).toHaveBeenCalledWith(expect.objectContaining({ itemId: 'item-1', quantity: 5 }));
    expect(refresh).toHaveBeenCalledOnce();
  });

  it('disables the button while the request is in flight', async () => {
    let finish!: (value: unknown) => void;
    allocate.mockReturnValue(new Promise(resolve => { finish = resolve; }));
    render(<AllocateStockForm items={items} />);
    allocateFive();
    const button = await screen.findByRole('button', { name: 'Allocating…' });
    expect((button as HTMLButtonElement).disabled).toBe(true);
    finish({ ok: true, data: { allocationId: 'abcdef12-0000' } });
    await screen.findByRole('button', { name: 'Allocate stock' });
  });

  it('shows the server error and reuses the same key on retry', async () => {
    allocate.mockResolvedValue({ ok: false, error: 'Insufficient stock' });
    render(<AllocateStockForm items={items} />);
    allocateFive();
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Insufficient stock'));
    allocateFive();
    await waitFor(() => expect(allocate).toHaveBeenCalledTimes(2));
    expect(allocate.mock.calls[1][0].idempotencyKey).toBe(allocate.mock.calls[0][0].idempotencyKey);
  });
});

describe('ApprovalsClient', () => {
  it('lets a manager approve a request created by someone else', async () => {
    decide.mockResolvedValue({ ok: true, data: undefined });
    render(<ApprovalsClient requests={[request]} userRole="PROCUREMENT_MANAGER" />);
    fireEvent.click(screen.getByRole('button', { name: /Approve Request/ }));
    await waitFor(() => expect(decide).toHaveBeenCalledWith('approve', 'request-1', expect.anything()));
  });

  it('replaces Approve with an explanation on the manager\'s own request', () => {
    render(<ApprovalsClient requests={[{ ...request, isOwn: true }]} userRole="PROCUREMENT_MANAGER" />);
    expect(screen.queryByRole('button', { name: /Approve Request/ })).toBeNull();
    expect(screen.getByText(/another manager must approve it/)).toBeTruthy();
  });

  it('hides the decision buttons from an auditor', () => {
    render(<ApprovalsClient requests={[request]} userRole="AUDITOR" />);
    expect(screen.queryByRole('button', { name: /Approve Request/ })).toBeNull();
  });
});

describe('PasswordRecoveryForm', () => {
  it('replaces the form with the API message after success', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ message: 'Check your inbox.' }) }));
    render(<PasswordRecoveryForm />);
    fireEvent.submit(document.querySelector('form')!);
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Check your inbox.'));
    expect(document.querySelector('form')).toBeNull();
  });

  it('keeps the form and explains a lost connection', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    render(<PasswordRecoveryForm token="abc" />);
    fireEvent.submit(document.querySelector('form')!);
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Connection failed. Please try again.'));
    expect(screen.getByLabelText('New password')).toBeTruthy();
  });
});

describe('Shared pieces', () => {
  it('error boundary shows a safe message and retries', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const reset = vi.fn();
    render(<ErrorBoundary error={Object.assign(new Error('SELECT secret'), { digest: 'ref-1' })} reset={reset} />);
    expect(screen.getByRole('alert').textContent).not.toContain('SELECT secret');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(reset).toHaveBeenCalledOnce();
  });

  it('read-only badge is announced as text', () => {
    render(<ReadOnlyBadge />);
    expect(screen.getByText('Read-only access')).toBeTruthy();
  });

  it('theme context provider and hook share the chosen theme', async () => {
    function Probe() { const { theme, setTheme } = useTheme(); return <button onClick={() => setTheme('dark')}>{theme}</button>; }
    render(<ThemeProvider attribute="class" defaultTheme="light"><Probe /></ThemeProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'light' }));
    await screen.findByRole('button', { name: 'dark' });
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });
});
