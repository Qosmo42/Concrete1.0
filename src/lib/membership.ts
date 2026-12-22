import plansJson from "@/data/plans.json";
import membersJson from "@/data/members.json";
import contentsJson from "@/data/contents.json";
import forumJson from "@/data/forum.json";
import communityJson from "@/data/community.json";
import type {
  AuthSession,
  BillingCycle,
  CommunityDataset,
  ContentAccess,
  ContentItem,
  ForumDataset,
  ForumReply,
  ForumSortOption,
  ForumState,
  ForumThread,
  MemberProfile,
  MembersDataset,
  MembershipTier,
  PlanItem,
  PlansDataset,
} from "./membership-types";

export const plansData = plansJson as PlansDataset;
export const membersData = membersJson as MembersDataset;
export const contentsData = contentsJson as ContentItem[];
export const forumData = forumJson as ForumDataset;
export const communityData = communityJson as CommunityDataset;

export function formatRupiah(amount: number): string {
  if (amount <= 0) return "Rp0";
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatDateId(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return isoDate;
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

export function isProTier(tier: MembershipTier): boolean {
  return tier === "pro_monthly" || tier === "pro_yearly";
}

export function canAccessContent(
  tier: MembershipTier,
  access: ContentAccess
): boolean {
  if (access === "free") return true;
  return isProTier(tier);
}

export function canPostInForum(tier: MembershipTier): boolean {
  return tier !== "guest";
}

export function getTierLabel(tier: MembershipTier): string {
  switch (tier) {
    case "pro_yearly":
      return "Pro Tahunan";
    case "pro_monthly":
      return "Pro Bulanan";
    case "free":
      return "Member Gratis";
    default:
      return "Tamu";
  }
}

export function calculateYearlySavings(
  monthlyPrice: number,
  yearlyTotalPrice: number
): { savingsAmount: number; savingsPercent: number } {
  const fullYearMonthly = monthlyPrice * 12;
  if (fullYearMonthly <= 0 || yearlyTotalPrice >= fullYearMonthly) {
    return { savingsAmount: 0, savingsPercent: 0 };
  }
  const savingsAmount = fullYearMonthly - yearlyTotalPrice;
  const savingsPercent = Math.round((savingsAmount / fullYearMonthly) * 100);
  return { savingsAmount, savingsPercent };
}

export function getDisplayPlanPrice(
  plan: PlanItem,
  cycle: BillingCycle
): { primary: string; subtitle: string } {
  if (plan.id === "free") {
    return { primary: "Rp0", subtitle: "Gratis selamanya" };
  }
  if (cycle === "yearly" && plan.id === "pro_yearly") {
    return {
      primary: `${formatRupiah(plan.yearlyMonthlyEquivalent)}`,
      subtitle: `/ bulan · ditagih ${formatRupiah(plan.yearlyTotalPrice)} / tahun`,
    };
  }
  if (cycle === "yearly" && plan.id === "pro_monthly") {
    return {
      primary: `${formatRupiah(plan.yearlyMonthlyEquivalent)}`,
      subtitle: `/ bulan · hemat jika pindah ke Tahunan`,
    };
  }
  return {
    primary: `${formatRupiah(plan.monthlyPrice)}`,
    subtitle: "/ bulan · bayar fleksibel",
  };
}

export function getMemberById(id: string | null): MemberProfile | undefined {
  if (!id) return undefined;
  return membersData.members.find((m) => m.id === id);
}

export function getContentBySlug(slug: string): ContentItem | undefined {
  return contentsData.find((c) => c.slug === slug);
}

export function getContentCategories(): string[] {
  const cats = new Set<string>();
  for (const item of contentsData) {
    cats.add(item.category);
  }
  return ["Semua", ...Array.from(cats)];
}

export function createGuestSession(): AuthSession {
  return {
    tier: "guest",
    memberId: null,
    name: "Pengunjung Tamu",
    email: "",
    role: "Belum masuk akun",
    city: "Indonesia",
    bio: "Masuk dengan akun demo untuk menguji akses konten eksklusif dan fitur diskusi forum.",
    avatar: "/images/avatar-guest.webp",
    validUntil: null,
    savedContentIds: [],
  };
}

export function createSessionFromMember(member: MemberProfile): AuthSession {
  return {
    tier: member.tier,
    memberId: member.id,
    name: member.name,
    email: member.email,
    role: member.role,
    city: member.city,
    bio: member.bio,
    avatar: member.avatar,
    isMentor: member.isMentor,
    validUntil: member.validUntil,
    savedContentIds: [],
  };
}

export function createDemoSession(tier: MembershipTier): AuthSession {
  if (tier === "guest") return createGuestSession();
  const demo = membersData.demoAccounts.find((d) => d.tier === tier);
  const member = getMemberById(demo?.memberId ?? null);
  if (!member) return createGuestSession();
  return createSessionFromMember(member);
}

export function getDefaultForumState(): ForumState {
  return {
    threads: forumData.threads,
    replies: forumData.replies,
    upvotedThreadIds: [],
    upvotedReplyIds: [],
  };
}

export function countRepliesForThread(
  replies: ForumReply[],
  threadId: string
): number {
  return replies.filter((r) => r.threadId === threadId).length;
}

export function filterAndSortThreads(
  threads: ForumThread[],
  replies: ForumReply[],
  options: {
    channelId?: string;
    query?: string;
    sort?: ForumSortOption;
  }
): ForumThread[] {
  const { channelId = "ch-all", query = "", sort = "latest" } = options;
  const q = query.trim().toLowerCase();

  const filtered = threads.filter((t) => {
    const matchChannel = channelId === "ch-all" || t.channelId === channelId;
    if (!matchChannel) return false;
    if (!q) return true;
    const inTags = t.tags.some((tag) => tag.toLowerCase().includes(q));
    return (
      t.title.toLowerCase().includes(q) ||
      t.body.toLowerCase().includes(q) ||
      t.authorName.toLowerCase().includes(q) ||
      inTags
    );
  });

  return [...filtered].sort((a, b) => {
    if (a.pinned && !b.pinned) return -1;
    if (!a.pinned && b.pinned) return 1;
    if (sort === "popular") return b.upvotes - a.upvotes;
    if (sort === "most_discussed") {
      return (
        countRepliesForThread(replies, b.id) -
        countRepliesForThread(replies, a.id)
      );
    }
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });
}

export function toggleUpvoteItem<T extends { id: string; upvotes: number }>(
  items: T[],
  upvotedIds: string[],
  targetId: string
): { items: T[]; upvotedIds: string[] } {
  const alreadyUpvoted = upvotedIds.includes(targetId);
  const nextIds = alreadyUpvoted
    ? upvotedIds.filter((id) => id !== targetId)
    : [...upvotedIds, targetId];
  const nextItems = items.map((item) => {
    if (item.id !== targetId) return item;
    return {
      ...item,
      upvotes: Math.max(0, item.upvotes + (alreadyUpvoted ? -1 : 1)),
    };
  });
  return { items: nextItems, upvotedIds: nextIds };
}

export function computeValidUntilDate(tier: MembershipTier): string | null {
  if (tier === "guest" || tier === "free") return null;
  const date = new Date();
  if (tier === "pro_yearly") {
    date.setFullYear(date.getFullYear() + 1);
  } else {
    date.setMonth(date.getMonth() + 1);
  }
  return date.toISOString().slice(0, 10);
}

export function generateResourceFileContent(
  title: string,
  fileName: string,
  summary: string
): string {
  return [
    `# ${title}`,
    `File: ${fileName}`,
    `Sumber: LingkarKarya Club (Demo Resource)`,
    "",
    summary,
    "",
    "Catatan: Berkas ini adalah contoh template siap unduh untuk demo perpustakaan konten eksklusif LingkarKarya Club.",
  ].join("\n");
}
