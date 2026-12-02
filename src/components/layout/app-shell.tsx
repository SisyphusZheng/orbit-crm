'use client';

import { useQuery } from '@tanstack/react-query';
import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import { Menu, Orbit } from 'lucide-react';
import { ErrorState } from '@/components/common/error-state';
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import {
  api, AUTH_IDENTITY_CHANGED_EVENT, AUTH_UNAUTHORIZED_EVENT, bindApiWorkspace,
} from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';
import { getSupabaseBrowserClient, isSupabaseConfigured } from '@/lib/supabase';
import { restoreWorkspace, switchWorkspaceDocument, type WorkspaceSummary } from '@/lib/workspace-selection';
import { PageLoading } from './page-loading';
import { Sidebar } from './sidebar';
import { WorkspaceCreateDialog } from './workspace-create-dialog';
import { WorkspaceClockDialog } from './workspace-clock-dialog';
import { WorkspaceInviteDialog } from './workspace-invite-dialog';
import { WorkspaceMembersDialog } from './workspace-members-dialog';

const CommandPalette = dynamic(() => import('./command-palette').then((mod) => mod.CommandPalette), {
  ssr: false,
});

export interface Me {
  id: string;
  email: string;
  name: string | null;
}

async function loadAppContext(signal: AbortSignal) {
  const me = await api<Me>('/me', { signal });
  const workspaces = await api<WorkspaceSummary[]>('/workspaces', { signal, expectedProfileId: me.id });
  signal.throwIfAborted();
  const { workspace: active, redirecting } = restoreWorkspace(me.id, workspaces);
  if (!redirecting) bindApiWorkspace({ profileId: me.id, workspaceId: active?.id ?? null });
  return { me, workspaces, active, redirecting };
}

function useAuthBoundary(profileId: string | undefined) {
  useEffect(() => {
    const reload = () => window.location.reload();
    const login = () => window.location.replace('/login');
    const refreshRestoredPage = (event: PageTransitionEvent) => {
      if (event.persisted) reload();
    };
    window.addEventListener('pageshow', refreshRestoredPage);
    window.addEventListener(AUTH_UNAUTHORIZED_EVENT, login);
    window.addEventListener(AUTH_IDENTITY_CHANGED_EVENT, reload);

    let unsubscribe: (() => void) | undefined;
    let disposed = false;
    if (isSupabaseConfigured && profileId) {
      void getSupabaseBrowserClient().then((client) => {
        if (disposed || !client) return;
        const { data } = client.auth.onAuthStateChange((event, session) => {
          if (event === 'SIGNED_OUT' || (event === 'INITIAL_SESSION' && !session)) login();
          else if (session && session.user.id !== profileId) reload();
        });
        unsubscribe = () => data.subscription.unsubscribe();
      });
    }

    return () => {
      disposed = true;
      unsubscribe?.();
      window.removeEventListener('pageshow', refreshRestoredPage);
      window.removeEventListener(AUTH_UNAUTHORIZED_EVENT, login);
      window.removeEventListener(AUTH_IDENTITY_CHANGED_EVENT, reload);
    };
  }, [profileId]);
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const [navigationOpen, setNavigationOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [membersOpen, setMembersOpen] = useState(false);
  const [clockOpen, setClockOpen] = useState(false);
  const context = useQuery({
    queryKey: queryKeys.appContext,
    queryFn: ({ signal }) => loadAppContext(signal),
    staleTime: Infinity,
    retry: false,
  });
  const data = context.data;
  useAuthBoundary(data?.me.id);

  if (context.isPending || data?.redirecting) {
    return <main aria-busy="true" aria-label="正在加载工作区"><PageLoading /></main>;
  }
  if (context.isError) {
    return (
      <main>
        <ErrorState
          title="工作区加载失败"
          message={context.error.message}
          onRetry={() => void context.refetch()}
          retrying={context.isFetching}
        />
      </main>
    );
  }
  if (!data?.active) {
    return (
      <main className="flex flex-col items-center">
        <ErrorState title="暂无可用工作区" message="请联系管理员邀请您加入。" />
        <Button asChild variant="outline"><a href="/join">接受工作区邀请</a></Button>
      </main>
    );
  }

  const { me, workspaces, active } = data;
  const navigation = (
    <Sidebar
      me={me}
      workspaces={workspaces}
      active={active}
      onSwitch={(workspaceId) => {
        if (workspaceId !== active.id) switchWorkspaceDocument(me.id, workspaceId);
      }}
      onCreate={() => {
        setNavigationOpen(false);
        setCreateOpen(true);
      }}
      onInvite={() => {
        setNavigationOpen(false);
        setInviteOpen(true);
      }}
      onManageMembers={() => {
        setNavigationOpen(false);
        setMembersOpen(true);
      }}
      onManageClock={() => {
        setNavigationOpen(false);
        setClockOpen(true);
      }}
    />
  );

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-background text-foreground md:flex-row">
      <a href="#workspace-content" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-card focus:p-3">跳至主内容</a>
      <div className="hidden w-56 shrink-0 md:block">{navigation}</div>
      <header className="flex h-14 shrink-0 items-center justify-between border-b bg-sidebar px-4 md:hidden">
        <span className="flex items-center gap-2 font-semibold"><Orbit className="size-5 text-primary" />Orbit CRM</span>
        <Sheet open={navigationOpen} onOpenChange={setNavigationOpen}>
          <SheetTrigger asChild><Button size="icon" variant="ghost" aria-label="打开工作区导航"><Menu /></Button></SheetTrigger>
          <SheetContent side="left" className="w-72 gap-0 p-0" aria-describedby={undefined}>
            <SheetTitle className="sr-only">工作区导航</SheetTitle>
            <div className="h-full pt-12 bg-sidebar" onClick={(event) => {
              if (event.target instanceof Element && event.target.closest('a, [data-open-search]')) setNavigationOpen(false);
            }}>{navigation}</div>
          </SheetContent>
        </Sheet>
      </header>
      <main id="workspace-content" tabIndex={-1} className="min-h-0 min-w-0 flex-1 overflow-y-auto">{children}</main>
      <CommandPalette />
      {createOpen && (
        <WorkspaceCreateDialog
          onClose={() => setCreateOpen(false)}
          onCreated={(id) => switchWorkspaceDocument(me.id, id)}
        />
      )}
      {inviteOpen && <WorkspaceInviteDialog onClose={() => setInviteOpen(false)} />}
      {membersOpen && <WorkspaceMembersDialog onClose={() => setMembersOpen(false)} />}
      {clockOpen && <WorkspaceClockDialog initial={active.timeZone} onClose={() => setClockOpen(false)} />}
    </div>
  );
}
