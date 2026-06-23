import { DonationService } from './donation.service';
import prisma from '../config/database';

// Mock Prisma
jest.mock('../config/database');

describe('DonationService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('createDonation', () => {
    it('should create a donation successfully', async () => {
      const mockCampaign = {
        id: '1',
        status: 'ACTIVE',
      };

      const mockDonation = {
        id: '1',
        campaignId: '1',
        amount: 100,
        status: 'PENDING',
      };

      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue(mockCampaign);
      (prisma.donation.create as jest.Mock).mockResolvedValue(mockDonation);

      const result = await DonationService.createDonation({
        campaignId: '1',
        amount: 100,
        currency: 'XLM',
      });

      expect(result).toHaveProperty('id');
      expect(result.status).toBe('PENDING');
    });

    it('should create a donation with non-XLM currency', async () => {
      const mockCampaign = {
        id: '1',
        status: 'ACTIVE',
      };

      const mockDonation = {
        id: '2',
        campaignId: '1',
        amount: 50,
        currency: 'USDC',
        status: 'PENDING',
      };

      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue(mockCampaign);
      (prisma.donation.create as jest.Mock).mockResolvedValue(mockDonation);

      const result = await DonationService.createDonation({
        campaignId: '1',
        amount: 50,
        currency: 'USDC',
      });

      expect(result.currency).toBe('USDC');
    });

    it('should throw error if campaign not found', async () => {
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue(null);

      await expect(
        DonationService.createDonation({
          campaignId: '1',
          amount: 100,
          currency: 'XLM',
        })
      ).rejects.toThrow('Campaign not found');
    });

    it('should throw error if campaign is not active', async () => {
      const mockCampaign = {
        id: '1',
        status: 'DRAFT',
      };

      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue(mockCampaign);

      await expect(
        DonationService.createDonation({
          campaignId: '1',
          amount: 100,
          currency: 'XLM',
        })
      ).rejects.toThrow('Campaign is not active');
    });
  });

  describe('confirmDonation', () => {
    it('should confirm a donation successfully', async () => {
      const mockDonation = {
        id: '1',
        status: 'PENDING',
        campaign: { id: '1' },
      };

      const mockUpdated = {
        id: '1',
        status: 'CONFIRMED',
        blockchainTxHash: 'tx123',
      };

      (prisma.donation.findUnique as jest.Mock).mockResolvedValue(mockDonation);
      (prisma.donation.update as jest.Mock).mockResolvedValue(mockUpdated);

      const result = await DonationService.confirmDonation('1', 'tx123');

      expect(result.status).toBe('CONFIRMED');
      expect(result.blockchainTxHash).toBe('tx123');
    });

    it('should confirm a donation with conversion metadata', async () => {
      const mockDonation = {
        id: '1',
        status: 'PENDING',
        amount: 50,
        currency: 'USDC',
        campaign: { id: '1' },
      };

      const mockUpdated = {
        id: '1',
        status: 'CONFIRMED',
        blockchainTxHash: 'tx456',
        baseCurrency: 'XLM',
        exchangeRate: 10.5,
        convertedAmount: 525,
        conversionTimestamp: new Date(),
      };

      (prisma.donation.findUnique as jest.Mock).mockResolvedValue(mockDonation);
      (prisma.donation.update as jest.Mock).mockResolvedValue(mockUpdated);

      const result = await DonationService.confirmDonation('1', 'tx456', {
        baseCurrency: 'XLM',
        exchangeRate: 10.5,
        convertedAmount: 525,
      });

      expect(result.status).toBe('CONFIRMED');
      expect(result.baseCurrency).toBe('XLM');
      expect(result.exchangeRate).toBe(10.5);
      expect(result.convertedAmount).toBe(525);
    });

    it('should throw error if donation already confirmed', async () => {
      const mockDonation = {
        id: '1',
        status: 'CONFIRMED',
        campaign: { id: '1' },
      };

      (prisma.donation.findUnique as jest.Mock).mockResolvedValue(mockDonation);

      await expect(DonationService.confirmDonation('1', 'tx123')).rejects.toThrow('Donation already confirmed');
    });
  });

  describe('getDonations', () => {
    it('should return paginated donations', async () => {
      const mockDonations = [
        { id: '1', amount: 100, currency: 'XLM', status: 'CONFIRMED' },
        { id: '2', amount: 50, currency: 'USDC', status: 'CONFIRMED' },
      ];

      (prisma.donation.findMany as jest.Mock).mockResolvedValue(mockDonations);
      (prisma.donation.count as jest.Mock).mockResolvedValue(2);

      const result = await DonationService.getDonations({}, {
        page: 1,
        limit: 10,
        sortBy: 'createdAt',
        sortOrder: 'desc',
      });

      expect(result).toHaveProperty('data');
      expect(result).toHaveProperty('pagination');
      expect(result.data).toHaveLength(2);
    });

    it('should filter donations by currency', async () => {
      const mockDonations = [
        { id: '2', amount: 50, currency: 'USDC', status: 'CONFIRMED' },
      ];

      (prisma.donation.findMany as jest.Mock).mockResolvedValue(mockDonations);
      (prisma.donation.count as jest.Mock).mockResolvedValue(1);

      const result = await DonationService.getDonations({ currency: 'USDC' }, {
        page: 1,
        limit: 10,
        sortBy: 'createdAt',
        sortOrder: 'desc',
      });

      expect(result.data).toHaveLength(1);
      expect(result.data[0].currency).toBe('USDC');
    });
  });

  describe('getDonationSummaryByCurrency', () => {
    it('should return donation summary grouped by currency', async () => {
      const mockSummary = [
        { currency: 'XLM', _sum: { amount: 1000, convertedAmount: 1000 }, _count: { id: 5 }, _avg: { amount: 200 } },
        { currency: 'USDC', _sum: { amount: 500, convertedAmount: 5250 }, _count: { id: 3 }, _avg: { amount: 166.67 } },
      ];

      (prisma.donation.groupBy as jest.Mock).mockResolvedValue(mockSummary);

      const result = await DonationService.getDonationSummaryByCurrency('campaign1');

      expect(result).toHaveLength(2);
      expect(result[0].currency).toBe('XLM');
      expect(result[0].totalAmount).toBe(1000);
      expect(result[0].count).toBe(5);
      expect(result[1].currency).toBe('USDC');
      expect(result[1].convertedTotal).toBe(5250);
    });
  });
});
