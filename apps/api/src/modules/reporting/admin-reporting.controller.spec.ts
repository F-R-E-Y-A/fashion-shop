import type { Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AdminReportingController } from './admin-reporting.controller.js';
import type { AdminReportSummaryResponse } from './dto/admin-report-summary.response.js';
import type { ReportingService } from './reporting.service.js';
import type { ReportingAggregatorService } from './reporting-aggregator.service.js';

describe('AdminReportingController (Issue #108 & #197)', () => {
  let controller: AdminReportingController;
  let mockReportingService: {
    getSummaryReport: ReturnType<typeof vi.fn>;
    exportRevenueCsv: ReturnType<typeof vi.fn>;
  };
  let mockAggregator: {
    refreshSnapshot: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    mockReportingService = {
      getSummaryReport: vi.fn(),
      exportRevenueCsv: vi.fn(),
    };
    mockAggregator = {
      refreshSnapshot: vi.fn(),
    };
    controller = new AdminReportingController(
      mockReportingService as unknown as ReportingService,
      mockAggregator as unknown as ReportingAggregatorService,
    );
  });

  it('goi dung phuong thuc getSummaryReport cua ReportingService', async () => {
    const mockResponse: AdminReportSummaryResponse = {
      status: 'READY',
      metadata: null,
      range: { from: '2026-10-14', to: '2026-11-12', timezone: 'Asia/Ho_Chi_Minh', days: 30 },
      summary: null,
      dailyMoney: [],
      ordersByStatus: [],
      topDeliveredProducts: [],
    };
    mockReportingService.getSummaryReport.mockResolvedValueOnce(mockResponse);

    const query = { from: '2026-10-14', to: '2026-11-12', top: 10 as const };
    const result = await controller.getSummaryReport(query);

    expect(mockReportingService.getSummaryReport).toHaveBeenCalledWith(query);
    expect(result).toBe(mockResponse);
  });

  it('goi aggregator.refreshSnapshot va tra trang thai READY/SKIPPED_LOCK', async () => {
    mockAggregator.refreshSnapshot.mockResolvedValueOnce({
      success: true,
      snapshotVersion: '7',
      asOf: '2026-12-04T09:00:00.000Z',
    });

    const ready = await controller.refreshSnapshot();
    expect(ready).toEqual({
      status: 'READY',
      snapshotVersion: '7',
      asOf: '2026-12-04T09:00:00.000Z',
    });

    mockAggregator.refreshSnapshot.mockResolvedValueOnce({
      success: false,
      skippedDueToLock: true,
    });
    const skipped = await controller.refreshSnapshot();
    expect(skipped).toEqual({
      status: 'SKIPPED_LOCK',
      snapshotVersion: null,
      asOf: null,
    });
  });

  it('khong lo thong bao loi Prisma/DB tho khi refreshSnapshot that bai', async () => {
    mockAggregator.refreshSnapshot.mockResolvedValueOnce({
      success: false,
      error: 'PrismaClientKnownRequestError: relation "reporting.daily_revenue" does not exist',
    });

    await expect(controller.refreshSnapshot()).rejects.toThrow(
      'Không thể làm mới dữ liệu báo cáo lúc này.',
    );
  });

  it('xuat CSV doanh thu dat header text/csv utf-8 va Content-Disposition', async () => {
    mockReportingService.exportRevenueCsv.mockResolvedValueOnce({
      csv: '\uFEFFNgày,Tiền đã thu\r\n',
      filename: 'doanh-thu-2026-12-01_2026-12-04.csv',
    });
    const setHeader = vi.fn();
    const res = { setHeader } as unknown as Response;

    const body = await controller.exportRevenueCsv({ from: '2026-12-01', to: '2026-12-04' }, res);

    expect(body).toBe('\uFEFFNgày,Tiền đã thu\r\n');
    expect(setHeader).toHaveBeenCalledWith('Content-Type', 'text/csv; charset=utf-8');
    expect(setHeader).toHaveBeenCalledWith(
      'Content-Disposition',
      'attachment; filename="doanh-thu-2026-12-01_2026-12-04.csv"',
    );
  });
});
