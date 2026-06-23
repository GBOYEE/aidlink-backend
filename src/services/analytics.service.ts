import prisma from '../config/database';
import logger from '../config/logger';

export class AnalyticsService {
  static async getCampaignAnalytics(campaignId: string): Promise<any> {
    const campaign = await prisma.campaign.findUnique({
      where: { id: campaignId },
      include: {
        _count: {
          select: {
            donations: true,
            beneficiaries: true,
            distributions: true,
          },
        },
        donations: {
          where: { status: 'CONFIRMED' },
          select: {
            amount: true,
            currency: true,
            convertedAmount: true,
            baseCurrency: true,
            createdAt: true,
          },
        },
        distributions: {
          select: {
            amount: true,
            currency: true,
            status: true,
            createdAt: true,
          },
        },
      },
    });

    if (!campaign) {
      throw new Error('Campaign not found');
    }

    // Group donations by currency for accurate multi-currency reporting
    const donationsByCurrency: Record<string, { total: number; count: number }> = {};
    let totalConverted = 0;
    let hasConversionData = false;

    for (const d of campaign.donations) {
      const curr = d.currency || 'XLM';
      if (!donationsByCurrency[curr]) {
        donationsByCurrency[curr] = { total: 0, count: 0 };
      }
      donationsByCurrency[curr].total += Number(d.amount);
      donationsByCurrency[curr].count += 1;

      if (d.convertedAmount && d.baseCurrency) {
        totalConverted += Number(d.convertedAmount);
        hasConversionData = true;
      }
    }

    const totalDonations = campaign.donations.length;

    // Group distributions by currency
    const distributionsByCurrency: Record<string, { total: number; count: number }> = {};
    for (const d of campaign.distributions) {
      if (d.status !== 'COMPLETED') continue;
      const curr = d.currency || 'XLM';
      if (!distributionsByCurrency[curr]) {
        distributionsByCurrency[curr] = { total: 0, count: 0 };
      }
      distributionsByCurrency[curr].total += Number(d.amount);
      distributionsByCurrency[curr].count += 1;
    }

    // Calculate progress percentage
    const progress = Number(campaign.targetAmount) > 0
      ? (Number(campaign.currentAmount) / Number(campaign.targetAmount)) * 100
      : 0;

    // Daily donation trend (last 30 days) - grouped by currency
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    const dailyDonations = await prisma.donation.groupBy({
      by: ['createdAt', 'currency'],
      where: {
        campaignId,
        status: 'CONFIRMED',
        createdAt: { gte: thirtyDaysAgo },
      },
      _sum: { amount: true },
      _count: true,
    });

    return {
      campaign: {
        id: campaign.id,
        title: campaign.title,
        targetAmount: campaign.targetAmount,
        targetCurrency: campaign.targetCurrency || 'XLM',
        currentAmount: campaign.currentAmount,
        progress,
        status: campaign.status,
      },
      donations: {
        total: totalDonations,
        byCurrency: donationsByCurrency,
        convertedTotal: hasConversionData ? totalConverted : null,
        count: campaign._count.donations,
      },
      distributions: {
        total: campaign._count.distributions,
        byCurrency: distributionsByCurrency,
        completed: campaign.distributions.filter(d => d.status === 'COMPLETED').length,
      },
      beneficiaries: {
        total: campaign._count.beneficiaries,
      },
      dailyTrend: dailyDonations,
    };
  }

  static async getDonorAnalytics(userId: string): Promise<any> {
    const donations = await prisma.donation.findMany({
      where: { userId, status: 'CONFIRMED' },
      include: {
        campaign: {
          select: {
            id: true,
            title: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    // Group totals by currency instead of mixing
    const byCurrency: Record<string, number> = {};
    for (const d of donations) {
      const curr = d.currency || 'XLM';
      byCurrency[curr] = (byCurrency[curr] || 0) + Number(d.amount);
    }

    const campaignsSupported = new Set(donations.map(d => d.campaignId)).size;

    // Monthly donation trend with currency grouping
    const monthlyDonations = await prisma.$queryRaw`
      SELECT
        DATE_TRUNC('month', "createdAt") as month,
        currency,
        SUM(amount) as total,
        COUNT(*) as count
      FROM "Donation"
      WHERE "userId" = ${userId}
        AND "status" = 'CONFIRMED'
      GROUP BY DATE_TRUNC('month', "createdAt"), currency
      ORDER BY month DESC
      LIMIT 12
    `;

    return {
      byCurrency,
      totalDonations: donations.length,
      campaignsSupported,
      recentDonations: donations.slice(0, 10),
      monthlyTrend: monthlyDonations,
    };
  }

  static async getOrganizationAnalytics(organizationId: string): Promise<any> {
    const campaigns = await prisma.campaign.findMany({
      where: { organizationId },
      include: {
        _count: {
          select: {
            donations: true,
            beneficiaries: true,
            distributions: true,
          },
        },
        donations: {
          where: { status: 'CONFIRMED' },
          select: {
            amount: true,
            currency: true,
            convertedAmount: true,
            baseCurrency: true,
          },
        },
      },
    });

    const totalCampaigns = campaigns.length;
    const activeCampaigns = campaigns.filter(c => c.status === 'ACTIVE').length;

    // Aggregate funds by currency across all campaigns
    const fundsByCurrency: Record<string, number> = {};
    let convertedTotal = 0;
    let hasConversionData = false;

    for (const c of campaigns) {
      for (const d of c.donations) {
        const curr = d.currency || 'XLM';
        fundsByCurrency[curr] = (fundsByCurrency[curr] || 0) + Number(d.amount);

        if (d.convertedAmount && d.baseCurrency) {
          convertedTotal += Number(d.convertedAmount);
          hasConversionData = true;
        }
      }
    }

    const totalBeneficiaries = campaigns.reduce((sum, c) => sum + c._count.beneficiaries, 0);
    const totalDistributions = campaigns.reduce((sum, c) => sum + c._count.distributions, 0);

    return {
      campaigns: {
        total: totalCampaigns,
        active: activeCampaigns,
        completed: campaigns.filter(c => c.status === 'COMPLETED').length,
      },
      funds: {
        byCurrency: fundsByCurrency,
        convertedTotal: hasConversionData ? convertedTotal : null,
        avgPerCampaign: totalCampaigns > 0 ? Object.values(fundsByCurrency).reduce((a, b) => a + b, 0) / totalCampaigns : 0,
      },
      impact: {
        totalBeneficiaries,
        totalDistributions,
      },
    };
  }

  static async getPlatformAnalytics(): Promise<any> {
    const [
      totalUsers,
      totalCampaigns,
      totalDonations,
      totalDistributions,
      totalBeneficiaries,
      recentUsers,
      recentCampaigns,
    ] = await Promise.all([
      prisma.user.count(),
      prisma.campaign.count(),
      prisma.donation.count({ where: { status: 'CONFIRMED' } }),
      prisma.distribution.count({ where: { status: 'COMPLETED' } }),
      prisma.beneficiary.count(),
      prisma.user.findMany({
        take: 5,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          email: true,
          username: true,
          role: true,
          createdAt: true,
        },
      }),
      prisma.campaign.findMany({
        take: 5,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          title: true,
          status: true,
          currentAmount: true,
          targetAmount: true,
          createdAt: true,
        },
      }),
    ]);

    // Aggregate funds by currency instead of a single total
    const fundsByCurrency = await prisma.donation.groupBy({
      by: ['currency'],
      where: { status: 'CONFIRMED' },
      _sum: { amount: true, convertedAmount: true },
      _count: { id: true },
    });

    const distributedByCurrency = await prisma.distribution.groupBy({
      by: ['currency'],
      where: { status: 'COMPLETED' },
      _sum: { amount: true },
      _count: { id: true },
    });

    return {
      overview: {
        totalUsers,
        totalCampaigns,
        totalDonations,
        totalDistributions,
        totalBeneficiaries,
      },
      financials: {
        raisedByCurrency: fundsByCurrency.map((f: any) => ({
          currency: f.currency,
          total: f._sum.amount || 0,
          convertedTotal: f._sum.convertedAmount || null,
          count: f._count.id,
        })),
        distributedByCurrency: distributedByCurrency.map((d: any) => ({
          currency: d.currency,
          total: d._sum.amount || 0,
          count: d._count.id,
        })),
      },
      recent: {
        users: recentUsers,
        campaigns: recentCampaigns,
      },
    };
  }

  static async generateReport(reportType: string, filters: any): Promise<any> {
    switch (reportType) {
      case 'campaign':
        if (!filters.campaignId) {
          throw new Error('Campaign ID is required for campaign report');
        }
        return this.getCampaignAnalytics(filters.campaignId);

      case 'donor':
        if (!filters.userId) {
          throw new Error('User ID is required for donor report');
        }
        return this.getDonorAnalytics(filters.userId);

      case 'organization':
        if (!filters.organizationId) {
          throw new Error('Organization ID is required for organization report');
        }
        return this.getOrganizationAnalytics(filters.organizationId);

      case 'platform':
        return this.getPlatformAnalytics();

      default:
        throw new Error('Invalid report type');
    }
  }
}
