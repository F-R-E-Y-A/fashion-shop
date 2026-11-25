import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { FitFeedbackBar } from './FitFeedbackBar.js';
import { reviewKeys } from './reviews.api.js';

describe('Fit feedback near PDP sizes', () => {
  it('UC-03.5/AC8 dùng số tổng hợp đã duyệt và hiện phần trăm bằng chữ', () => {
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
    client.setQueryData(reviewKeys.summary('sample'), {
      fit: { total: 10, tooSmall: 7, trueToSize: 2, tooLarge: 1 },
    });
    render(
      <QueryClientProvider client={client}>
        <FitFeedbackBar slug="sample" />
      </QueryClientProvider>,
    );
    expect(screen.getByRole('figure')).toHaveTextContent('Độ vừa theo 10 phản hồi');
    expect(screen.getByText('Chật 70%')).toBeVisible();
    expect(screen.getByText('Vừa 20%')).toBeVisible();
    expect(screen.getByText('Rộng 10%')).toBeVisible();
  });
});
