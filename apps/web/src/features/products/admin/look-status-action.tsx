import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';

import { classifyRequestError } from '@/core';
import {
  adminAccessGeneration,
  SessionChangedError,
  useAdminForbidden,
  useAuth,
} from '@/features/account';
import { ActionFeedback, ConfirmDialog } from '@/ui';

import { type AdminLook, adminLooksKeys, lookMutationProblem } from './admin-looks.api.js';

type Target = Pick<AdminLook, 'id' | 'title' | 'isActive' | 'source' | 'updatedAt'>;
interface Notice {
  key: number;
  scope: string;
  tone: 'success' | 'error' | 'warning';
  message: string;
  reload?: boolean;
}

/**
 * Bat/tat mot bo phoi (ADR-217). Tat goi DELETE: may chu chi tat mem (isActive=false), khong xoa dong.
 * Bat goi PATCH isActive=true kem expectedUpdatedAt. Ca hai chuyen bo sang nguon ADMIN.
 */
export function useLookStatusAction() {
  const client = useQueryClient();
  const { user, authenticatedRequest: request, getSessionEpoch } = useAuth();
  const actor = user?.id ?? '';
  const epoch = getSessionEpoch();
  const { markForbidden } = useAdminForbidden(actor, getSessionEpoch);
  const sessionScope = `${actor}:${epoch}`;
  const [target, setTarget] = useState<Target | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const noticeSeq = useRef(0);
  const openerRef = useRef<HTMLElement | null>(null);

  const show = (next: Omit<Notice, 'key' | 'scope'>) => {
    noticeSeq.current += 1;
    setNotice({ ...next, key: noticeSeq.current, scope: sessionScope });
  };
  const clearNotice = useCallback(() => setNotice(null), []);

  const mutation = useMutation({
    retry: 0,
    mutationFn: async (look: Target) => {
      const stamp = { epoch: getSessionEpoch(), access: adminAccessGeneration(client, actor) };
      const path = `/admin/looks/${encodeURIComponent(look.id)}`;
      const updated = look.isActive
        ? await request<AdminLook>(path, { method: 'DELETE' })
        : await request<AdminLook>(path, {
            method: 'PATCH',
            body: { isActive: true, expectedUpdatedAt: look.updatedAt },
          });
      if (
        stamp.epoch !== getSessionEpoch() ||
        stamp.access !== adminAccessGeneration(client, actor)
      )
        throw new SessionChangedError();
      return updated;
    },
    onSuccess: (updated) => {
      client.setQueryData(adminLooksKeys.detail(actor, updated.id), updated);
      void client.invalidateQueries({ queryKey: adminLooksKeys.lists(actor) });
      setTarget(null);
      show({
        tone: 'success',
        message: updated.isActive
          ? `Đã bật lại bộ "${updated.title}".`
          : `Đã gỡ bộ "${updated.title}" khỏi cửa hàng.`,
      });
    },
    onError: (error) => {
      setTarget(null);
      if (error instanceof SessionChangedError) return;
      if (classifyRequestError(error, 'mutation') === 'forbidden') {
        markForbidden();
        return;
      }
      const problem = lookMutationProblem(error);
      show({
        tone: problem.kind === 'unknown' ? 'warning' : 'error',
        message: problem.text,
        reload: problem.kind === 'conflict' || problem.kind === 'unknown',
      });
    },
  });

  const reload = () => {
    setNotice(null);
    void client.invalidateQueries({ queryKey: adminLooksKeys.all(actor) });
  };

  return {
    target,
    pending: mutation.isPending,
    notice: notice?.scope === sessionScope ? notice : null,
    sessionScope,
    open: (look: Target, opener?: HTMLElement | null) => {
      openerRef.current = opener ?? null;
      setTarget(look);
    },
    close: () => {
      if (!mutation.isPending) setTarget(null);
    },
    confirm: () => {
      if (target && !mutation.isPending) mutation.mutate(target);
    },
    clearNotice,
    reload,
    openerRef,
  };
}

export type LookStatusAction = ReturnType<typeof useLookStatusAction>;

export function LookStatusDialog({ action }: { action: LookStatusAction }) {
  const look = action.target;
  const turningOff = look?.isActive ?? false;
  const ruleImpact =
    look?.source === 'RULE'
      ? [
          'Bộ đang do luật ghép tự động: sau thao tác này bộ chuyển sang nguồn Quản trị và script ghép không cập nhật hay ghép lại bộ này nữa.',
        ]
      : [];
  return (
    <ConfirmDialog
      open={Boolean(look)}
      title={turningOff ? 'Gỡ bộ phối khỏi cửa hàng?' : 'Bật lại bộ phối?'}
      subject={look?.title ?? ''}
      impacts={
        turningOff
          ? [
              'Bộ không còn hiện trên cửa hàng.',
              'Máy chủ không xoá hẳn: bộ vẫn nằm trong danh sách với trạng thái Đang tắt và bật lại được.',
              ...ruleImpact,
            ]
          : ['Bộ hiện lại trên cửa hàng khi mọi món trong bộ còn bán.', ...ruleImpact]
      }
      confirmLabel={turningOff ? 'Gỡ bộ phối' : 'Bật bộ phối'}
      pendingLabel={turningOff ? 'Đang gỡ…' : 'Đang bật…'}
      tone={turningOff ? 'danger' : 'primary'}
      pending={action.pending}
      onConfirm={action.confirm}
      onClose={action.close}
      returnFocusRef={action.openerRef}
    />
  );
}

export function LookStatusFeedback({ action }: { action: LookStatusAction }) {
  const { notice } = action;
  if (!notice) return null;
  return (
    <ActionFeedback
      noticeKey={notice.key}
      sessionScope={action.sessionScope}
      tone={notice.tone}
      message={notice.message}
      onDismiss={action.clearNotice}
      action={notice.reload ? { label: 'Tải lại danh sách', onClick: action.reload } : undefined}
    />
  );
}
