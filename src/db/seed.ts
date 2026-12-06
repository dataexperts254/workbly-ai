import { eq, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  adminSettings,
  affiliateLinks,
  affiliatePartners,
  exchangeRates,
  jobCategories,
  jobProviders,
  jobs,
  membershipPlans,
  permissions,
  pricingSettings,
  projectCommissions,
  projectContracts,
  rolePermissions,
  roles,
} from './schema.ts';

let seedPromise: Promise<void> | null = null;

export async function ensureSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = runIdempotentSeed().catch((err) => {
      seedPromise = null;
      console.error('Seed check error:', err);
      throw err;
    });
  }
  return seedPromise;
}

async function runIdempotentSeed(): Promise<void> {
  // 1. Seed Roles
  const roleSeeds = [
    {
      slug: 'member',
      name: 'Member',
      description: 'Standard marketplace worker with tier-based job allocation and referral access.',
    },
    {
      slug: 'admin',
      name: 'Administrator',
      description: 'Operations administrator managing jobs, providers, submissions, and member support. Restricted from Owner financial ledger controls.',
    },
    {
      slug: 'finance_admin',
      name: 'Financial Administrator',
      description: 'Authorized financial controller with access to payouts, ledger reconciliation, and owner revenue dashboards.',
    },
    {
      slug: 'owner',
      name: 'Platform Owner',
      description: 'Full marketplace owner access including revenue analytics, profitability, expenses, pricing, and RBAC governance.',
    },
  ];

  for (const r of roleSeeds) {
    await db.insert(roles).values(r).onConflictDoNothing();
  }

  // 2. Seed Permissions
  const permSeeds = [
    { code: 'jobs.manage', name: 'Manage Jobs', category: 'marketplace', description: 'Create, edit, publish, pause, and close jobs' },
    { code: 'providers.verify', name: 'Verify Providers', category: 'marketplace', description: 'Register, verify, and suspend job providers' },
    { code: 'submissions.review', name: 'Review Submissions', category: 'operations', description: 'Approve, reject, and request corrections on worker tasks' },
    { code: 'withdrawals.process', name: 'Process Withdrawals', category: 'finance', description: 'Approve and reconcile worker and referral M-Pesa payouts' },
    { code: 'referrals.manage', name: 'Manage Referrals', category: 'growth', description: 'Review referral conversions and reverse fraudulent commissions' },
    { code: 'owner.revenue.view', name: 'Owner Revenue Dashboard', category: 'owner', description: 'Access owner gross/retained revenue, expenses, and net profit reports' },
    { code: 'owner.pricing.edit', name: 'Edit Pricing & Rates', category: 'owner', description: 'Modify subscription USD pricing, commission rates, and exchange rate overrides' },
  ];

  for (const p of permSeeds) {
    await db.insert(permissions).values(p).onConflictDoNothing();
  }

  const allRoles = await db.select().from(roles);
  const allPerms = await db.select().from(permissions);
  const roleMap = new Map(allRoles.map((r) => [r.slug, r.id]));
  const permMap = new Map(allPerms.map((p) => [p.code, p.id]));

  const assignPerm = async (roleSlug: string, permCode: string) => {
    const rId = roleMap.get(roleSlug);
    const pId = permMap.get(permCode);
    if (rId && pId) {
      await db.insert(rolePermissions).values({ roleId: rId, permissionId: pId }).onConflictDoNothing();
    }
  };

  for (const code of ['jobs.manage', 'providers.verify', 'submissions.review', 'withdrawals.process', 'referrals.manage']) {
    await assignPerm('admin', code);
    await assignPerm('finance_admin', code);
    await assignPerm('owner', code);
  }
  for (const code of ['owner.revenue.view', 'owner.pricing.edit']) {
    await assignPerm('finance_admin', code);
    await assignPerm('owner', code);
  }

  // 3. Seed 4 Membership Plans (All prices in USD, Quarterly default = 90 days)
  const planSeeds = [
    {
      slug: 'free',
      name: 'Free Member',
      audienceLabel: 'For new workers getting started',
      description: 'Start with 2 micro-tasks per week ($0.01–$0.02 per task) from unverified providers. Upgrade to Verified for $2.00+ jobs.',
      priceUsd: '0.00',
      billingIntervalDays: 90,
      weeklyJobLimit: 2,
      allowVerifiedProviders: false,
      allowProExclusive: false,
      allowTopRatedExclusive: false,
      featuresJson: [
        '2 micro-task opportunities per week ($0.01–$0.02)',
        'Access to unverified-provider starter tasks',
        'Basic member dashboard & work history',
        'Submission & USD earnings tracking',
        '10% referral programme access',
      ],
      sortOrder: 1,
    },
    {
      slug: 'verified',
      name: 'Verified Member',
      audienceLabel: 'For consistent weekly earners',
      description: 'Unlock verified-provider jobs paying from $2.00+ per task and at least 10 eligible tasks every week. Converted from KSh 299/mo reference.',
      priceUsd: '6.90',
      billingIntervalDays: 90,
      weeklyJobLimit: 10,
      allowVerifiedProviders: true,
      allowProExclusive: false,
      allowTopRatedExclusive: false,
      featuresJson: [
        'At least 10 verified jobs per week ($2.00+ per task)',
        'Access to Verified & Unverified providers',
        'Premium AI & research categories',
        'Priority job notifications & recommendations',
        'Enhanced earnings dashboard & analytics',
      ],
      sortOrder: 2,
    },
    {
      slug: 'pro',
      name: 'Pro Worker',
      audienceLabel: 'For dedicated digital specialists',
      description: 'Priority access to Pro-exclusive AI evaluation, annotation, and high-reward projects at $5 per quarter.',
      priceUsd: '5.00',
      billingIntervalDays: 90,
      weeklyJobLimit: 10,
      allowVerifiedProviders: true,
      allowProExclusive: true,
      allowTopRatedExclusive: false,
      featuresJson: [
        'All Verified Member benefits included',
        'At least 10 eligible jobs per week',
        'Access to Pro-exclusive jobs',
        'Priority consideration on selected projects',
        'Advanced work analytics & priority support',
      ],
      sortOrder: 3,
    },
    {
      slug: 'top_rated',
      name: 'Top-Rated Worker',
      audienceLabel: 'For full-access power earners',
      description: 'Unlimited eligible opportunities, highest-paying verified client tasks, and Top-Rated badge at $8 per quarter.',
      priceUsd: '8.00',
      billingIntervalDays: 90,
      weeklyJobLimit: -1,
      allowVerifiedProviders: true,
      allowProExclusive: true,
      allowTopRatedExclusive: true,
      featuresJson: [
        'All Pro Worker benefits included',
        'Unlimited eligible opportunities weekly',
        'Top-Rated membership badge & priority queue',
        'Exclusive enterprise & managed projects',
        'Highest tier access & priority support',
      ],
      sortOrder: 4,
    },
  ];

  for (const plan of planSeeds) {
    await db.insert(membershipPlans).values(plan).onConflictDoNothing();
  }

  // 4. Pricing Settings
  const settingSeeds = [
    { key: 'referral_commission_pct', valueText: '10.00', valueNumeric: '10.0000', description: 'Default referral commission percentage on eligible subscription payments.' },
    { key: 'referral_attribution_days', valueText: '90', valueNumeric: '90.0000', description: 'Referral attribution window in days from registration.' },
    { key: 'project_commission_pct', valueText: '10.00', valueNumeric: '10.0000', description: 'Managed client-funded project commission percentage.' },
    { key: 'min_worker_withdrawal_usd', valueText: '5.00', valueNumeric: '5.0000', description: 'Minimum USD balance required for worker job earnings withdrawal.' },
    { key: 'min_referral_withdrawal_usd', valueText: '2.00', valueNumeric: '2.0000', description: 'Minimum USD balance required for referral commission withdrawal.' },
    { key: 'default_billing_interval_days', valueText: '90', valueNumeric: '90.0000', description: 'Default paid subscription billing interval in days (Quarterly = 90).' },
  ];

  for (const s of settingSeeds) {
    await db.insert(pricingSettings).values(s).onConflictDoNothing();
  }

  // 5. Initial Exchange Rate if none exists
  const rateCount = await db.select({ count: sql<number>`count(*)::int` }).from(exchangeRates);
  if ((rateCount[0]?.count ?? 0) === 0) {
    await db.insert(exchangeRates).values({
      baseCurrency: 'USD',
      quoteCurrency: 'KES',
      rate: '129.5000',
      source: 'manual',
      notes: 'Initial Kenya launch reference rate ($1 USD = KES 129.50)',
      isActive: true,
    });
  }

  // 6. Focused Job Categories (6 Core Types)
  const categorySeeds = [
    {
      slug: 'swahili-translation-jobs',
      name: 'Swahili Translation Jobs',
      description: 'English-to-Swahili and Swahili-to-English document, audio, subtitle, and product localization tasks.',
      iconName: 'Languages',
      isPremium: true,
      isActive: true,
      sortOrder: 1,
    },
    {
      slug: 'simple-entry-jobs',
      name: 'Simple Entry Jobs',
      description: 'Straightforward receipt entry, form digitization, listing verification, and clean record updates.',
      iconName: 'Table',
      isPremium: false,
      isActive: true,
      sortOrder: 2,
    },
    {
      slug: 'simple-excel-tasks',
      name: 'Simple Excel Tasks',
      description: 'Spreadsheet cleanup, duplicate removal, basic SUM/VLOOKUP formulas, and CSV row verification.',
      iconName: 'FileSpreadsheet',
      isPremium: false,
      isActive: true,
      sortOrder: 3,
    },
    {
      slug: 'ai-removal-jobs',
      name: 'AI Removal Jobs',
      description: 'Humanize AI-generated drafts, strip robotic phrasing and watermarks, and review AI background removal QA.',
      iconName: 'Eraser',
      isPremium: true,
      isActive: true,
      sortOrder: 4,
    },
    {
      slug: 'prompt-writing-jobs',
      name: 'Prompt Writing Jobs',
      description: 'Write clear prompts, structured instructions, and English/Swahili test scenarios for AI assistants.',
      iconName: 'PenTool',
      isPremium: true,
      isActive: true,
      sortOrder: 5,
    },
    {
      slug: 'ai-jobs',
      name: 'AI Jobs',
      description: 'AI response evaluation, dataset labelling, model accuracy audits, and human-in-the-loop quality tasks.',
      iconName: 'Cpu',
      isPremium: true,
      isActive: true,
      sortOrder: 6,
    },
  ];

  const activeCategorySlugs = categorySeeds.map((c) => c.slug);

  for (const c of categorySeeds) {
    await db
      .insert(jobCategories)
      .values(c)
      .onConflictDoUpdate({
        target: jobCategories.slug,
        set: {
          name: c.name,
          description: c.description,
          iconName: c.iconName,
          isPremium: c.isPremium,
          isActive: true,
          sortOrder: c.sortOrder,
        },
      });
  }

  // Deactivate legacy categories outside the 6 active job types without breaking historical FKs
  await db
    .update(jobCategories)
    .set({ isActive: false })
    .where(
      sql`${jobCategories.slug} NOT IN (${sql.join(
        activeCategorySlugs.map((s) => sql`${s}`),
        sql`, `
      )})`
    );

  // 7. Sample Providers & Sample Jobs (Explicitly tagged isSample: true)
  const providerCount = await db.select({ count: sql<number>`count(*)::int` }).from(jobProviders);
  if ((providerCount[0]?.count ?? 0) === 0) {
    await db.insert(jobProviders).values([
      {
        name: 'Savannah AI Labs (Sample Verified)',
        websiteUrl: 'https://example.com/savannah-ai',
        sourceUrl: 'https://example.com/savannah-ai/partner-program',
        classification: 'verified',
        verificationStatus: 'verified',
        reliabilityScore: 98,
        partnershipNotes: 'Sample verified partner for Swahili translation, prompt writing, AI removal, and AI jobs.',
        contactEmail: 'ops@savannah-sample.example',
        isSample: true,
      },
      {
        name: 'Nairobi Digital Research Panel (Sample Unverified)',
        websiteUrl: 'https://example.com/nairobi-panel',
        sourceUrl: 'https://example.com/nairobi-panel/tasks',
        classification: 'unverified',
        verificationStatus: 'pending',
        reliabilityScore: 82,
        partnershipNotes: 'Sample unverified starter entry feed accessible to Free Members.',
        contactEmail: 'panel@nairobi-sample.example',
        isSample: true,
      },
      {
        name: 'Equinox Data Operations (Sample Verified)',
        websiteUrl: 'https://example.com/equinox-data',
        sourceUrl: 'https://example.com/equinox-data/tasks',
        classification: 'verified',
        verificationStatus: 'verified',
        reliabilityScore: 95,
        partnershipNotes: 'Sample verified partner for simple entry, Excel tasks, and AI cleanup QA.',
        contactEmail: 'datasets@equinox-sample.example',
        isSample: true,
      },
      {
        name: 'KaziMicro Open Tasks (Sample Unverified)',
        websiteUrl: 'https://example.com/kazimicro',
        sourceUrl: 'https://example.com/kazimicro/feed',
        classification: 'unverified',
        verificationStatus: 'pending',
        reliabilityScore: 79,
        partnershipNotes: 'Sample unverified micro-task feed for Free tier onboarding.',
        contactEmail: 'tasks@kazimicro-sample.example',
        isSample: true,
      },
    ]);
  }

  const allProviders = await db.select().from(jobProviders).orderBy(jobProviders.id);
  const verifiedSavannah =
    allProviders.find((p) => p.classification === 'verified')?.id ?? allProviders[0].id;
  const unverifiedPanel =
    allProviders.find((p) => p.classification === 'unverified')?.id ?? allProviders[0].id;
  const verifiedEquinox =
    allProviders.filter((p) => p.classification === 'verified')[1]?.id ?? verifiedSavannah;
  const unverifiedKazi =
    allProviders.filter((p) => p.classification === 'unverified')[1]?.id ?? unverifiedPanel;

  const catRows = await db.select().from(jobCategories);
  const catBySlug = new Map(catRows.map((c) => [c.slug, c.id]));

  const thirtyDaysLater = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  const now = new Date();

  const sampleJobs = [
    // Only 2 Free-tier starter micro-tasks paying very small amounts ($0.01 - $0.02)
    {
      jobCode: 'WRK-SAMPLE-101',
      title: 'Quick Store Receipt & Merchant Name Simple Entry',
      description: 'Enter merchant name, date, and total from 2 short retail receipt snippets into a clean form.',
      categoryId: catBySlug.get('simple-entry-jobs')!,
      providerId: unverifiedPanel,
      sourceUrl: 'https://example.com/nairobi-panel/simple-entry',
      instructions: 'Type the exact merchant name and receipt total shown in the snippet and submit.',
      requiredSkillsJson: ['Basic Typing', 'Attention to Detail'],
      difficulty: 'beginner',
      estimatedDuration: '3 mins',
      rewardUsd: '0.01',
      availablePositions: 50,
      publishedAt: now,
      deadlineAt: thirtyDaysLater,
      eligibleTiersJson: ['free', 'verified', 'pro', 'top_rated'],
      minTier: 'free',
      submissionRequirements: 'Submit entered merchant name and receipt total.',
      paymentConditions: 'Free micro-task · Paid in USD upon QA check.',
      status: 'published',
      isFeatured: true,
      isSponsored: false,
      isSample: true,
    },
    {
      jobCode: 'WRK-SAMPLE-102',
      title: 'Basic 10-Row Excel Sheet Column Cleanup',
      description: 'Fix capitalization and remove extra spaces across 10 sample customer rows in a small Excel sheet.',
      categoryId: catBySlug.get('simple-excel-tasks')!,
      providerId: unverifiedKazi,
      sourceUrl: 'https://example.com/kazimicro/excel-cleanup',
      instructions: 'Standardize name casing, trim extra spaces, and confirm all 10 rows match cleanly.',
      requiredSkillsJson: ['Basic Excel', 'Accuracy'],
      difficulty: 'beginner',
      estimatedDuration: '5 mins',
      rewardUsd: '0.02',
      availablePositions: 40,
      publishedAt: now,
      deadlineAt: thirtyDaysLater,
      eligibleTiersJson: ['free', 'verified', 'pro', 'top_rated'],
      minTier: 'free',
      submissionRequirements: 'Paste cleaned rows or confirmation summary.',
      paymentConditions: 'Free micro-task · 100% accuracy required.',
      status: 'published',
      isFeatured: false,
      isSponsored: false,
      isSample: true,
    },

    // 16 Verification-required tasks ($2.00+) across all 6 job types
    {
      jobCode: 'WRK-SAMPLE-203',
      title: 'Simple Entry: Business Directory Contact Verification (40 Rows)',
      description: 'Check and enter verified phone numbers, opening hours, and town names for 40 local business listings.',
      categoryId: catBySlug.get('simple-entry-jobs')!,
      providerId: verifiedEquinox,
      sourceUrl: 'https://example.com/equinox-data/directory-entry',
      instructions: 'Confirm active contact details and enter missing town and category fields cleanly.',
      requiredSkillsJson: ['Data Entry', 'Accuracy', 'Basic English'],
      difficulty: 'beginner',
      estimatedDuration: '20 mins',
      rewardUsd: '2.00',
      availablePositions: 60,
      publishedAt: now,
      deadlineAt: thirtyDaysLater,
      eligibleTiersJson: ['verified', 'pro', 'top_rated'],
      minTier: 'verified',
      submissionRequirements: 'Submit completed batch ID and verified row count.',
      paymentConditions: 'Verified Member+ · Paid in USD upon QA review.',
      status: 'published',
      isFeatured: false,
      isSponsored: false,
      isSample: true,
    },
    {
      jobCode: 'WRK-SAMPLE-204',
      title: 'Simple Excel Task: Weekly Sales Sheet Duplicate Removal & Totals',
      description: 'Remove duplicate order lines, format dates, and add SUM totals on a 120-row sales workbook.',
      categoryId: catBySlug.get('simple-excel-tasks')!,
      providerId: verifiedEquinox,
      sourceUrl: 'https://example.com/equinox-data/excel-sales',
      instructions: 'Deduplicate matching invoice IDs, apply YYYY-MM-DD formatting, and verify column SUM totals.',
      requiredSkillsJson: ['Microsoft Excel', 'SUM Formulas', 'Duplicate Cleanup'],
      difficulty: 'beginner',
      estimatedDuration: '25 mins',
      rewardUsd: '2.50',
      availablePositions: 55,
      publishedAt: now,
      deadlineAt: thirtyDaysLater,
      eligibleTiersJson: ['verified', 'pro', 'top_rated'],
      minTier: 'verified',
      submissionRequirements: 'Submit final sheet totals and duplicate count summary.',
      paymentConditions: 'Verified Partner · Paid in USD upon QA check.',
      status: 'published',
      isFeatured: true,
      isSponsored: false,
      isSample: true,
    },
    {
      jobCode: 'WRK-SAMPLE-211',
      title: 'Simple Entry: Supplier Receipt Dates & Totals Digitization',
      description: 'Enter invoice numbers, dates, supplier names, and KES/USD amounts from 35 clear scanned receipts.',
      categoryId: catBySlug.get('simple-entry-jobs')!,
      providerId: verifiedEquinox,
      sourceUrl: 'https://example.com/equinox-data/receipt-entry',
      instructions: 'Transcribe all 35 receipt records matching exact decimal totals without rounding.',
      requiredSkillsJson: ['Fast Typing', 'Invoice Entry', 'Attention to Detail'],
      difficulty: 'beginner',
      estimatedDuration: '30 mins',
      rewardUsd: '2.75',
      availablePositions: 50,
      publishedAt: now,
      deadlineAt: thirtyDaysLater,
      eligibleTiersJson: ['verified', 'pro', 'top_rated'],
      minTier: 'verified',
      submissionRequirements: 'Submit batch completion reference and subtotal check.',
      paymentConditions: 'Verified Partner · Clean accuracy check required.',
      status: 'published',
      isFeatured: false,
      isSponsored: false,
      isSample: true,
    },
    {
      jobCode: 'WRK-SAMPLE-205',
      title: 'Simple Entry: E-Commerce SKU & Price Tag Catalog Entry (50 Items)',
      description: 'Enter product titles, SKU codes, pack sizes, and shelf prices from retail photos into a structured sheet.',
      categoryId: catBySlug.get('simple-entry-jobs')!,
      providerId: verifiedEquinox,
      sourceUrl: 'https://example.com/equinox-data/sku-entry',
      instructions: 'Match each product photo to its SKU code and enter the exact shelf price.',
      requiredSkillsJson: ['Catalog Entry', 'Spreadsheets', 'Accuracy'],
      difficulty: 'beginner',
      estimatedDuration: '35 mins',
      rewardUsd: '3.25',
      availablePositions: 45,
      publishedAt: now,
      deadlineAt: thirtyDaysLater,
      eligibleTiersJson: ['verified', 'pro', 'top_rated'],
      minTier: 'verified',
      submissionRequirements: 'Upload formatted CSV summary or paste verified SKU table.',
      paymentConditions: 'Verified Partner · 98% field accuracy required.',
      status: 'published',
      isFeatured: false,
      isSponsored: false,
      isSample: true,
    },
    {
      jobCode: 'WRK-SAMPLE-206',
      title: 'Swahili Translation: Customer Support FAQ Localization (EN to SW)',
      description: 'Translate 15 short customer helpdesk questions and answers from English into natural Kenyan Swahili.',
      categoryId: catBySlug.get('swahili-translation-jobs')!,
      providerId: verifiedSavannah,
      sourceUrl: 'https://example.com/savannah-ai/swahili-faq',
      instructions: 'Keep technical app terms clear and translate explanations into natural, polite Swahili.',
      requiredSkillsJson: ['Fluent Swahili', 'Fluent English', 'Localization'],
      difficulty: 'beginner',
      estimatedDuration: '35 mins',
      rewardUsd: '3.50',
      availablePositions: 45,
      publishedAt: now,
      deadlineAt: thirtyDaysLater,
      eligibleTiersJson: ['verified', 'pro', 'top_rated'],
      minTier: 'verified',
      submissionRequirements: 'Paste translated Swahili FAQ pairs or document link.',
      paymentConditions: 'Verified Partner · Human linguistic QA.',
      status: 'published',
      isFeatured: true,
      isSponsored: false,
      isSample: true,
    },
    {
      jobCode: 'WRK-SAMPLE-212',
      title: 'Simple Excel Task: Monthly Expense Sheet Formatting & Formulas',
      description: 'Clean category labels, apply currency formatting, and configure SUMIF totals in an SME expense template.',
      categoryId: catBySlug.get('simple-excel-tasks')!,
      providerId: verifiedEquinox,
      sourceUrl: 'https://example.com/equinox-data/excel-expenses',
      instructions: 'Use clean SUMIF formulas per expense category and highlight missing receipt flags.',
      requiredSkillsJson: ['Microsoft Excel', 'SUMIF / Formulas', 'Formatting'],
      difficulty: 'beginner',
      estimatedDuration: '40 mins',
      rewardUsd: '3.75',
      availablePositions: 40,
      publishedAt: now,
      deadlineAt: thirtyDaysLater,
      eligibleTiersJson: ['verified', 'pro', 'top_rated'],
      minTier: 'verified',
      submissionRequirements: 'Submit sheet link and reconciled category totals.',
      paymentConditions: 'Verified Partner · Spot-checked by QA.',
      status: 'published',
      isFeatured: false,
      isSponsored: false,
      isSample: true,
    },
    {
      jobCode: 'WRK-SAMPLE-207',
      title: 'AI Removal Job: Humanize & Rewrite AI-Drafted Articles (4 Drafts)',
      description: 'Remove repetitive AI phrases, clichés, and robotic transitions from 4 short business drafts so they read naturally.',
      categoryId: catBySlug.get('ai-removal-jobs')!,
      providerId: verifiedSavannah,
      sourceUrl: 'https://example.com/savannah-ai/ai-text-removal',
      instructions: 'Rewrite flagged paragraphs in crisp, natural human prose while preserving factual details.',
      requiredSkillsJson: ['English Editing', 'AI Text Cleanup', 'Natural Tone'],
      difficulty: 'intermediate',
      estimatedDuration: '40 mins',
      rewardUsd: '4.00',
      availablePositions: 40,
      publishedAt: now,
      deadlineAt: thirtyDaysLater,
      eligibleTiersJson: ['verified', 'pro', 'top_rated'],
      minTier: 'verified',
      submissionRequirements: 'Submit cleaned human-edited drafts and change notes.',
      paymentConditions: 'Verified Partner · Human editorial QA.',
      status: 'published',
      isFeatured: true,
      isSponsored: false,
      isSample: true,
    },
    {
      jobCode: 'WRK-SAMPLE-213',
      title: 'Swahili Translation: E-Commerce Product Descriptions (30 Items)',
      description: 'Translate 30 short retail and electronics product descriptions from English into clear Swahili.',
      categoryId: catBySlug.get('swahili-translation-jobs')!,
      providerId: verifiedSavannah,
      sourceUrl: 'https://example.com/savannah-ai/swahili-products',
      instructions: 'Translate bullet features accurately without machine-translation literal errors.',
      requiredSkillsJson: ['Fluent Swahili', 'Copy Translation', 'Accuracy'],
      difficulty: 'intermediate',
      estimatedDuration: '45 mins',
      rewardUsd: '4.50',
      availablePositions: 35,
      publishedAt: now,
      deadlineAt: thirtyDaysLater,
      eligibleTiersJson: ['verified', 'pro', 'top_rated'],
      minTier: 'verified',
      submissionRequirements: 'Paste completed Swahili product table or sheet URL.',
      paymentConditions: 'Verified Partner · Human linguistic QA.',
      status: 'published',
      isFeatured: false,
      isSponsored: false,
      isSample: true,
    },
    {
      jobCode: 'WRK-SAMPLE-208',
      title: 'Simple Excel Task: Inventory CSV Validation & VLOOKUP Check',
      description: 'Cross-check 250 stock rows against a master price list using VLOOKUP/XLOOKUP and flag mismatches.',
      categoryId: catBySlug.get('simple-excel-tasks')!,
      providerId: verifiedEquinox,
      sourceUrl: 'https://example.com/equinox-data/excel-vlookup',
      instructions: 'Match SKU codes with VLOOKUP, list unmatched rows in Tab 2, and summarize discrepancies.',
      requiredSkillsJson: ['Excel VLOOKUP', 'CSV Cleanup', 'Data Validation'],
      difficulty: 'intermediate',
      estimatedDuration: '45 mins',
      rewardUsd: '5.00',
      availablePositions: 30,
      publishedAt: now,
      deadlineAt: thirtyDaysLater,
      eligibleTiersJson: ['verified', 'pro', 'top_rated'],
      minTier: 'verified',
      submissionRequirements: 'Submit discrepancy summary and verified workbook link.',
      paymentConditions: 'Verified Partner · Formula audit required.',
      status: 'published',
      isFeatured: false,
      isSponsored: false,
      isSample: true,
    },
    {
      jobCode: 'WRK-SAMPLE-103',
      title: 'AI Removal Job: Strip AI Phrasing & Formatting Clutter from Emails',
      description: 'Clean up 12 outreach and client onboarding emails by removing stiff AI wording and fixing natural greetings.',
      categoryId: catBySlug.get('ai-removal-jobs')!,
      providerId: verifiedSavannah,
      sourceUrl: 'https://example.com/savannah-ai/ai-email-removal',
      instructions: 'Replace generic AI filler sentences with concise, realistic human business language.',
      requiredSkillsJson: ['Business Writing', 'AI Cleanup', 'Tone Editing'],
      difficulty: 'intermediate',
      estimatedDuration: '45 mins',
      rewardUsd: '5.50',
      availablePositions: 30,
      publishedAt: now,
      deadlineAt: thirtyDaysLater,
      eligibleTiersJson: ['verified', 'pro', 'top_rated'],
      minTier: 'verified',
      submissionRequirements: 'Paste all 12 human-revised email templates.',
      paymentConditions: 'Verified Partner · Original human voice QA.',
      status: 'published',
      isFeatured: false,
      isSponsored: false,
      isSample: true,
    },
    {
      jobCode: 'WRK-SAMPLE-209',
      title: 'Swahili Translation: Audio Podcast Subtitle Translation (15 Mins)',
      description: 'Translate and time-align a 15-minute Swahili-English business interview into clean English and Swahili subtitles.',
      categoryId: catBySlug.get('swahili-translation-jobs')!,
      providerId: verifiedSavannah,
      sourceUrl: 'https://example.com/savannah-ai/swahili-subtitles',
      instructions: 'Translate code-switched Swahili/English dialogue cleanly while preserving speaker tone.',
      requiredSkillsJson: ['Native Swahili', 'English Fluency', 'Subtitle Translation'],
      difficulty: 'intermediate',
      estimatedDuration: '55 mins',
      rewardUsd: '6.00',
      availablePositions: 25,
      publishedAt: now,
      deadlineAt: thirtyDaysLater,
      eligibleTiersJson: ['verified', 'pro', 'top_rated'],
      minTier: 'verified',
      submissionRequirements: 'Submit SRT/timestamped translation text.',
      paymentConditions: 'Verified Partner · Bilingual QA check.',
      status: 'published',
      isFeatured: false,
      isSponsored: false,
      isSample: true,
    },
    {
      jobCode: 'WRK-SAMPLE-210',
      title: 'Prompt Writing Job: Practical Business & Swahili Task Prompts (15 Sets)',
      description: 'Write 15 detailed real-world prompts covering invoices, customer replies, and Swahili translation workflows.',
      categoryId: catBySlug.get('prompt-writing-jobs')!,
      providerId: verifiedSavannah,
      sourceUrl: 'https://example.com/savannah-ai/prompt-sets',
      instructions: 'Each prompt must include role, context, constraints, and expected output format.',
      requiredSkillsJson: ['Prompt Writing', 'Clear Instructions', 'Structured Thinking'],
      difficulty: 'intermediate',
      estimatedDuration: '50 mins',
      rewardUsd: '6.50',
      availablePositions: 30,
      publishedAt: now,
      deadlineAt: thirtyDaysLater,
      eligibleTiersJson: ['verified', 'pro', 'top_rated'],
      minTier: 'verified',
      submissionRequirements: 'Submit 15 structured prompt cards and sample expected outputs.',
      paymentConditions: 'Verified Partner · Quality & originality review.',
      status: 'published',
      isFeatured: true,
      isSponsored: false,
      isSample: true,
    },
    {
      jobCode: 'WRK-SAMPLE-202',
      title: 'AI Removal Job: Image Background & Watermark Artifact Cleanup QA',
      description: 'Inspect 40 edited product images to remove leftover AI halo edges, smudged text, or background artifacts.',
      categoryId: catBySlug.get('ai-removal-jobs')!,
      providerId: verifiedEquinox,
      sourceUrl: 'https://example.com/equinox-data/ai-artifact-removal',
      instructions: 'Flag or clean leftover AI background artifacts and ensure clean product outlines across all 40 images.',
      requiredSkillsJson: ['Visual QA', 'Image Cleanup', 'Attention to Detail'],
      difficulty: 'intermediate',
      estimatedDuration: '60 mins',
      rewardUsd: '7.00',
      availablePositions: 25,
      publishedAt: now,
      deadlineAt: thirtyDaysLater,
      eligibleTiersJson: ['verified', 'pro', 'top_rated'],
      minTier: 'verified',
      submissionRequirements: 'Submit cleaned image batch ID and artifact QA log.',
      paymentConditions: 'Verified Partner · Clean edge QA required.',
      status: 'published',
      isFeatured: false,
      isSponsored: false,
      isSample: true,
    },
    {
      jobCode: 'WRK-SAMPLE-201',
      title: 'AI Job: Side-by-Side AI Answer Accuracy & Tone Grading',
      description: 'Compare two AI assistant responses across 12 African legal and financial prompts and score factuality and clarity.',
      categoryId: catBySlug.get('ai-jobs')!,
      providerId: verifiedSavannah,
      sourceUrl: 'https://example.com/savannah-ai/eval-batch-201',
      instructions: 'Grade Response A vs Response B using the 5-point rubric and write a concise justification for each.',
      requiredSkillsJson: ['Critical Reasoning', 'Fact-Checking', 'AI Evaluation'],
      difficulty: 'intermediate',
      estimatedDuration: '50 mins',
      rewardUsd: '8.50',
      availablePositions: 35,
      publishedAt: now,
      deadlineAt: thirtyDaysLater,
      eligibleTiersJson: ['verified', 'pro', 'top_rated'],
      minTier: 'verified',
      submissionRequirements: 'Submit completed evaluation table and justification notes.',
      paymentConditions: 'Verified Partner · Paid in USD upon QA review.',
      status: 'published',
      isFeatured: true,
      isSponsored: false,
      isSample: true,
    },
    {
      jobCode: 'WRK-SAMPLE-301',
      title: 'Pro Exclusive Prompt Writing: Multi-Turn Swahili AI Prompts',
      description: 'Author 15 multi-turn Swahili and English instruction prompts with gold-standard reference responses.',
      categoryId: catBySlug.get('prompt-writing-jobs')!,
      providerId: verifiedSavannah,
      sourceUrl: 'https://example.com/savannah-ai/pro-prompts',
      instructions: 'Test reasoning, summarization, and localized Kenyan business scenarios with original non-templated prompts.',
      requiredSkillsJson: ['Native Swahili', 'Prompt Writing', 'Editorial Clarity'],
      difficulty: 'advanced',
      estimatedDuration: '90 mins',
      rewardUsd: '14.00',
      availablePositions: 20,
      publishedAt: now,
      deadlineAt: thirtyDaysLater,
      eligibleTiersJson: ['pro', 'top_rated'],
      minTier: 'pro',
      submissionRequirements: 'Submit 15 multi-turn prompt-response pairs in structured markdown.',
      paymentConditions: 'Pro-Exclusive Verified Project · Paid upon senior QA sign-off.',
      status: 'published',
      isFeatured: false,
      isSponsored: true,
      isSample: true,
    },
    {
      jobCode: 'WRK-SAMPLE-401',
      title: 'Top-Rated Exclusive AI Job: Model Edge-Case & Safety Testing',
      description: 'Conduct structured robustness testing on multilingual AI models and document hallucination or safety failures.',
      categoryId: catBySlug.get('ai-jobs')!,
      providerId: verifiedSavannah,
      sourceUrl: 'https://example.com/savannah-ai/top-rated-ai',
      instructions: 'Test 20 edge-case scenarios across English and Swahili, recording exact prompts, model outputs, and severity ratings.',
      requiredSkillsJson: ['AI Testing', 'Structured QA', 'Risk Categorization'],
      difficulty: 'advanced',
      estimatedDuration: '2 hours',
      rewardUsd: '22.00',
      availablePositions: 15,
      publishedAt: now,
      deadlineAt: thirtyDaysLater,
      eligibleTiersJson: ['top_rated'],
      minTier: 'top_rated',
      submissionRequirements: 'Submit structured safety evaluation log and evidence summary.',
      paymentConditions: 'Top-Rated Exclusive · Priority payout upon verification.',
      status: 'published',
      isFeatured: false,
      isSponsored: true,
      isSample: true,
    },
  ];

  for (const job of sampleJobs) {
    await db
      .insert(jobs)
      .values(job)
      .onConflictDoUpdate({
        target: jobs.jobCode,
        set: {
          title: job.title,
          description: job.description,
          categoryId: job.categoryId,
          providerId: job.providerId,
          sourceUrl: job.sourceUrl,
          instructions: job.instructions,
          requiredSkillsJson: job.requiredSkillsJson,
          difficulty: job.difficulty,
          estimatedDuration: job.estimatedDuration,
          rewardUsd: job.rewardUsd,
          eligibleTiersJson: job.eligibleTiersJson,
          minTier: job.minTier,
          submissionRequirements: job.submissionRequirements,
          paymentConditions: job.paymentConditions,
          isFeatured: job.isFeatured,
          isSponsored: job.isSponsored,
          updatedAt: now,
        },
      });
  }

  // 8. Affiliate Partners (Legitimate disclosed affiliate links)
  const partnerCount = await db.select({ count: sql<number>`count(*)::int` }).from(affiliatePartners);
  if ((partnerCount[0]?.count ?? 0) === 0) {
    const insertedPartners = await db
      .insert(affiliatePartners)
      .values([
        {
          name: 'Grammarly Productivity Suite',
          category: 'Productivity Software',
          websiteUrl: 'https://www.grammarly.com',
          disclosureText: 'Workaby AI earns an authorized affiliate commission if you subscribe through our partner link.',
          commissionRateDesc: '20% CPA on Pro upgrades',
          agreementStatus: 'active',
          isActive: true,
        },
        {
          name: 'Coursera AI & Data Skills',
          category: 'Educational Platforms',
          websiteUrl: 'https://www.coursera.org',
          disclosureText: 'Disclosed educational affiliate partner helping Kenyan workers upskill in AI annotation and data analysis.',
          commissionRateDesc: '15% qualified course enrollment commission',
          agreementStatus: 'active',
          isActive: true,
        },
      ])
      .returning();

    await db.insert(affiliateLinks).values([
      {
        partnerId: insertedPartners[0].id,
        slug: 'grammarly-writers',
        targetUrl: 'https://www.grammarly.com',
        campaignName: 'Content Writers & QA Reviewers Toolkit',
      },
      {
        partnerId: insertedPartners[1].id,
        slug: 'coursera-ai-track',
        targetUrl: 'https://www.coursera.org',
        campaignName: 'AI Data & Prompt Engineering Upskilling',
      },
    ]);
  }

  // 9. Sample Managed Project Contract (10% Commission example: $1,000 -> $900 worker / $100 platform)
  const contractCount = await db.select({ count: sql<number>`count(*)::int` }).from(projectContracts);
  if ((contractCount[0]?.count ?? 0) === 0) {
    const [contract] = await db
      .insert(projectContracts)
      .values({
        contractCode: 'PRJ-SAMPLE-001',
        clientName: 'Savannah AI Labs (Sample Contract)',
        title: 'East Africa Multilingual Evaluation Sprint',
        revenueType: 'managed_project',
        totalValueUsd: '1000.00',
        workerPayoutUsd: '900.00',
        commissionPct: '10.00',
        platformCommissionUsd: '100.00',
        agreementVerified: true,
        status: 'completed',
        isSample: true,
      })
      .returning();

    await db.insert(projectCommissions).values({
      contractId: contract.id,
      amountUsd: '100.00',
      status: 'realized',
    });
  }

  // 10. General Admin Settings & Website Content
  const defaultAdminSettings = [
    {
      key: 'platform_identity',
      valueText: 'Workaby AI',
      category: 'general',
      valueJson: {
        name: 'Workaby AI',
        tagline: 'Your Gateway to Online Work.',
        primaryCurrency: 'USD',
        mpesaCurrency: 'KES',
        timezone: 'Africa/Nairobi',
        supportEmail: 'support@workaby.ke',
      },
    },
    {
      key: 'homepage_faq',
      valueText: 'FAQ Items',
      category: 'content',
      valueJson: {
        items: [
          {
            q: 'How do membership prices and M-Pesa payments work?',
            a: 'All Workaby AI prices, job rewards, and earnings are displayed in USD. When paying for a quarterly membership via M-Pesa, the live USD/KES exchange rate is applied and the exact KES amount is sent via Safaricom STK Push.',
          },
          {
            q: 'How does the 10% referral commission work?',
            a: 'Every member gets a unique referral code. When a referred member confirms a paid quarterly subscription ($5 Pro Worker or $8 Top-Rated, plus renewals/upgrades), you earn 10% in your Referral Wallet.',
          },
          {
            q: 'What is the difference between Top-Rated membership and the 50 Jobs Completed badge?',
            a: 'Top-Rated Worker is a paid $8/quarter membership tier granting unlimited eligible job access. Completing 50 approved tasks earns a separate 50 Jobs Completed achievement badge.',
          },
          {
            q: 'Can ordinary members post jobs?',
            a: 'No. Workaby AI centrally sources, verifies, and publishes all marketplace opportunities through authorized administrators to protect worker quality and payment integrity.',
          },
        ],
      },
    },
  ];

  for (const s of defaultAdminSettings) {
    await db.insert(adminSettings).values(s).onConflictDoNothing();
  }
}
