import { AnalyticsService } from './analytics.service';
import prisma from '../config/database';

// Mock Prisma
jest.mock('../config/database');

describe('AnalyticsService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('getCampaignAnalytics', () => {
    it('should return campaign analytics with multi-currency support', async () => {
      const mockCampaign = {
        id: '1',
        title: 'Test Campaign',
        targetAmount: 1000,
        targetCurrency: 'XLM',
        currentAmount: 500,
        status: 'ACTIVE',
        _count: {
          donations: 10,
          beneficiaries: 5,
          distributions: 3,
        },
        donations: [
          { amount: 100, currency: 'XLM', convertedAmount: 100, baseCurrency: 'XLM', createdAt: new Date() },
          { amount: 50, currency: 'USDC', convertedAmount: 525, baseCurrency: 'XLM', createdAt: new Date() },
        ],
        distributions: [
          { amount: 25, currency: 'XLM', status: 'COMPLETED', createdAt: new Date() },
        ],
      };

      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue(mockCampaign);
      (prisma.donation.groupBy as jest.Mock).mockResolvedValue([]);

      const result = await AnalyticsService.getCampaignAnalytics('1');

      expect(result).toHaveProperty('campaign');
      expect(result.campaign).toHaveProperty('targetCurrency');
      expect(result).toHaveProperty('donations');
      expect(result.donations).toHaveProperty('byCurrency');
      expect(result.donations.byCurrency).toHaveProperty('XLM');
      expect(result.donations.byCurrency).toHaveProperty('USDC');
      expect(result.donations.convertedTotal).toBe(625);
    });

    it('should handle donations without conversion data', async () => {
      const mockCampaign = {
        id: '1',
        title: 'Test Campaign',
        targetAmount: 1000,
        currentAmount: 200,
        status: 'ACTIVE',
        _count: {
          donations: 2,
          beneficiaries: 1,
          distributions: 0,
        },
        donations: [
          { amount: 100, currency: 'XLM', convertedAmount: null, baseCurrency: null, createdAt: new Date() },
          { amount: 100, currency: 'XLM', convertedAmount: null, baseCurrency: null, createdAt: new Date() },
        ],
        distributions: [],
      };

      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue(mockCampaign);
      (prisma.donation.groupBy as jest.Mock).mockResolvedValue([]);

      const result = await AnalyticsService.getCampaignAnalytics('1');

      expect(result.donations.byCurrency.XLM.total).toBe(200);
      expect(result.donations.convertedTotal).toBeNull();
    });

    it('should throw error if campaign not found', async () => {
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue(null);

      await expect(AnalyticsService.getCampaignAnalytics('1')).rejects.toThrow('Campaign not found');
    });
  });

  describe('getDonorAnalytics', () => {
    it('should return donor analytics grouped by currency', async () => {
      const mockDonations = [
        { amount: 100, currency: 'XLM', campaignId: '1', campaign: { id: '1', title: 'Campaign 1' } },
        { amount: 50, currency: 'USDC', campaignId: '2', campaign: { id: '2', title: 'Campaign 2' } },
        { amount: 200, currency: 'XLM', campaignId: '1', campaign: { id: '1', title: 'Campaign 1' } },
      ];

      (prisma.donation.findMany as jest.Mock).mockResolvedValue(mockDonations);
      (prisma.$queryRaw as jest.Mock).mockResolvedValue([]);

      const result = await AnalyticsService.getDonorAnalytics('user1');

      expect(result).toHaveProperty('byCurrency');
      expect(result.byCurrency.XLM).toBe(300);
      expect(result.byCurrency.USDC).toBe(50);
      expect(result.totalDonations).toBe(3);
    });
  });

  describe('getPlatformAnalytics', () => {
    it('should return platform analytics with currency grouping', async () => {
      (prisma.user.count as jest.Mock).mockResolvedValue(100);
      (prisma.campaign.count as jest.Mock).mockResolvedValue(20);
      (prisma.donation.count as jest.Mock).mockResolvedValue(500);
      (prisma.distribution.count as jest.Mock).mockResolvedValue(300);
      (prisma.beneficiary.count as jest.Mock).mockResolvedValue(50);
      (prisma.user.findMany as jest.Mock).mockResolvedValue([]);
      (prisma.campaign.findMany as jest.Mock).mockResolvedValue([]);
      (prisma.donation.groupBy as jest.Mock).mockResolvedValue([
        { currency: 'XLM', _sum: { amount: 10000, convertedAmount: 10000 }, _count: { id: 400 } },
        { currency: 'USDC', _sum: { amount: 5000, convertedAmount: 52500 }, _count: { id: 100 } },
      ]);
      (prisma.distribution.groupBy as jest.Mock).mockResolvedValue([
        { currency: 'XLM', _sum: { amount: 8000 }, _count: { id: 250 } },
      ]);

      const result = await AnalyticsService.getPlatformAnalytics();

      expect(result).toHaveProperty('overview');
      expect(result).toHaveProperty('financials');
      expect(result.financials).toHaveProperty('raisedByCurrency');
      expect(result.financials).toHaveProperty('distributedByCurrency');
      expect(result.financials.raisedByCurrency).toHaveLength(2);
    });
  });
});
