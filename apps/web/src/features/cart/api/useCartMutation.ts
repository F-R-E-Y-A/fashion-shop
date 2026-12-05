import { useMutation, useQueryClient } from '@tanstack/react-query';

import { useOptionalAuth } from '@/features/account';

import { type Cart, cartKeys } from './cart.api.js';

/** Huy GET cu truoc khi ghi; cac thao tac gio tren cung tab duoc xep hang va khong ghi de sau doi phien (BUG-008). */
export function useCartMutation<T>(mutationFn: (variables: T) => Promise<Cart | { ok: boolean }>) {
  const client = useQueryClient();
  const auth = useOptionalAuth();
  return useMutation({
    mutationKey: cartKeys.all,
    scope: { id: 'cart' },
    mutationFn,
    onMutate: async () => {
      const startEpoch = auth?.getSessionEpoch();
      const scope = auth ? `${auth.user?.id ?? 'guest'}:${startEpoch}` : undefined;
      await client.cancelQueries({ queryKey: cartKeys.all });
      return { startEpoch, scope };
    },
    onSuccess: (data, _variables, context) => {
      if (auth && auth.getSessionEpoch() !== context?.startEpoch) return;
      if ('cartId' in data) client.setQueryData(cartKeys.current(context?.scope), data);
    },
    onSettled: () => {
      if (client.isMutating({ mutationKey: cartKeys.all }) === 1) {
        return client.invalidateQueries({ queryKey: cartKeys.all });
      }
    },
  });
}
