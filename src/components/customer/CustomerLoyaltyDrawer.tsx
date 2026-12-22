import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Award,
  Bookmark,
  Coffee,
  Download,
  Gift,
  LogOut,
  Receipt,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  Cafe,
  CafeSettings,
  CustomerProfile,
  LoyaltyCard,
  LoyaltyReward,
  Order,
  RedemptionRecord,
  RedemptionRequest,
  StampRequest,
} from '../../types/models';
import {
  findOrCreateCustomerByUsername,
  isValidUsernameWithDigits,
  normalizeUsername,
  requestGiftRedemption,
} from '../../services/database';
import { downloadOrderBillPdf, formatDateTime, formatMoney } from '../../lib/formatters';

interface CustomerLoyaltyDrawerProps {
  open: boolean;
  onClose: () => void;
  cafe: Cafe;
  allCafes: Cafe[];
  settings: CafeSettings;
  customerProfile: CustomerProfile | null;
  onAuthChange: (profile: CustomerProfile | null) => void;
  loyaltyCard: LoyaltyCard | null;
  rewards: LoyaltyReward[];
  redemptions: RedemptionRecord[];
  redemptionRequests: RedemptionRequest[];
  orders: Order[];
  stampRequests: StampRequest[];
  onTrackOrder: (order: Order) => void;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}

export const CustomerLoyaltyDrawer: React.FC<CustomerLoyaltyDrawerProps> = ({
  open,
  onClose,
  cafe,
  allCafes,
  settings,
  customerProfile,
  onAuthChange,
  loyaltyCard,
  rewards,
  redemptions,
  redemptionRequests,
  orders,
  stampRequests,
  onTrackOrder,
  onToast,
}) => {
  const [tab, setTab] = useState<'card' | 'orders' | 'rewards' | 'saved'>('card');
  const [username, setUsername] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [requestingGiftId, setRequestingGiftId] = useState<string | null>(null);

  if (!open) return null;

  const sym = settings.currencySymbol || '₹';
  const requiredStamps = settings.stampsRequiredForReward || 5;
  const minPurchase = settings.minPurchaseForStamp || 0;
  const currentStamps = loyaltyCard?.stamps || 0;

  const myOrders = customerProfile
    ? orders
        .filter(
          (o) =>
            o.customerId === customerProfile.id ||
            (customerProfile.username &&
              normalizeUsername(o.customerUsername || '') ===
                normalizeUsername(customerProfile.username))
        )
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    : [];

  const myRedemptions = customerProfile
    ? redemptions
        .filter((r) => r.customerId === customerProfile.id)
        .sort((a, b) => b.redeemedAt.localeCompare(a.redeemedAt))
    : [];

  const myRedemptionRequests = customerProfile
    ? redemptionRequests
        .filter((r) => r.customerId === customerProfile.id)
        .sort((a, b) => b.requestedAt.localeCompare(a.requestedAt))
    : [];

  const myStampHistory = customerProfile
    ? stampRequests
        .filter((r) => r.customerId === customerProfile.id)
        .sort((a, b) => b.requestedAt.localeCompare(a.requestedAt))
    : [];

  const savedCafes = customerProfile
    ? allCafes.filter((c) => customerProfile.savedCafeIds?.includes(c.id))
    : [];

  const handleUsernameSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = normalizeUsername(username);
    if (!isValidUsernameWithDigits(clean)) {
      onToast('Username must include both letters and numbers (e.g. ananya24).', 'error');
      return;
    }
    setBusy(true);
    try {
      const profile = await findOrCreateCustomerByUsername({
        username: clean,
        name: name.trim() || undefined,
        cafeId: cafe.id,
      });
      onAuthChange(profile);
      onToast(`Welcome, @${profile.username}!`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to open profile.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRequestGift = async (reward: LoyaltyReward) => {
    if (!loyaltyCard) {
      onToast('Collect stamps by ordering before requesting a gift.', 'error');
      return;
    }
    setRequestingGiftId(reward.id);
    try {
      await requestGiftRedemption(loyaltyCard, reward);
      onToast(`Gift request sent for "${reward.title}"! Waiting for owner approval.`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not send gift request.', 'error');
    } finally {
      setRequestingGiftId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#1F140E]/50 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-lg h-full bg-[#FAF6F0] flex flex-col border-l border-[#E8DFD3] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 bg-white border-b border-[#E8DFD3]">
          <div className="flex items-center gap-2.5">
            <Award className="w-5 h-5 text-[#2E6F4E]" />
            <div>
              <h2 className="font-display text-lg font-semibold text-[#2C1E16] leading-tight">
                {customerProfile ? customerProfile.name : 'Loyalty & Orders'}
              </h2>
              {customerProfile && (
                <p className="text-xs text-[#6B472E] font-mono">
                  @{customerProfile.username}
                </p>
              )}
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            {customerProfile && (
              <button
                type="button"
                onClick={() => {
                  onAuthChange(null);
                  onToast('Signed out of customer profile.', 'success');
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#6B472E] hover:bg-[#F2EAE0] cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign out
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close loyalty drawer"
              className="p-2 rounded-lg text-[#6B472E] hover:bg-[#F2EAE0]"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {!customerProfile ? (
          <div className="flex-1 overflow-y-auto p-5">
            <div className="bg-white border border-[#E8DFD3] rounded-xl p-5">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#2E6F4E] mb-2">
                <Sparkles className="w-4 h-4" />
                <span>Simple username login · Never blocks menu access</span>
              </div>
              <h3 className="font-display text-xl font-semibold text-[#2C1E16]">
                Your Digital Stamp Card
              </h3>
              <p className="text-sm text-[#6B472E] mt-1">
                Enter your username (name with numbers, e.g. <span className="font-mono">rahul42</span>)
                to access your orders, stamps, and gifts at {cafe.name}.
              </p>

              <form onSubmit={handleUsernameSignIn} className="mt-5 space-y-3.5">
                <div>
                  <label className="block text-xs font-medium text-[#6B472E] mb-1">
                    Username (name + numbers) *
                  </label>
                  <input
                    type="text"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value.replace(/\s/g, ''))}
                    placeholder="e.g. ananya24"
                    className="w-full rounded-lg border border-[#E8DFD3] px-3.5 py-2.5 text-sm font-mono focus:outline-none focus:border-[#4A2E1B]"
                  />
                  {username && !isValidUsernameWithDigits(username) && (
                    <p className="mt-1 text-[11px] text-[#9B3426]">
                      Include letters and at least one number (e.g. ananya24).
                    </p>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#6B472E] mb-1">
                    Full Name (optional for returning users)
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Ananya Verma"
                    className="w-full rounded-lg border border-[#E8DFD3] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#4A2E1B]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-3 rounded-xl bg-[#4A2E1B] text-[#FAF6F0] text-sm font-semibold hover:bg-[#2C1E16] transition-colors disabled:opacity-60 cursor-pointer"
                >
                  {busy ? 'Opening profile...' : 'Open My Stamp Card'}
                </button>
              </form>

              <div className="mt-4 pt-4 border-t border-[#F2EAE0] text-xs text-[#8B654B]">
                Returning sample usernames: <span className="font-mono text-[#4A2E1B]">ananya24</span> (4 stamps) ·{' '}
                <span className="font-mono text-[#4A2E1B]">rohan88</span> (2 stamps)
              </div>
            </div>
          </div>
        ) : (
          <>
            {/* Navigation Tabs */}
            <div className="px-5 pt-3 bg-white border-b border-[#E8DFD3] flex gap-1 overflow-x-auto no-scrollbar">
              {[
                { id: 'card', label: 'Stamp Card', icon: Coffee },
                { id: 'orders', label: `Orders (${myOrders.length})`, icon: Receipt },
                { id: 'rewards', label: 'Gifts', icon: Gift },
                { id: 'saved', label: `Saved (${savedCafes.length})`, icon: Bookmark },
              ].map((t) => {
                const Icon = t.icon;
                const active = tab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTab(t.id as typeof tab)}
                    className={`inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-semibold border-b-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      active
                        ? 'border-[#4A2E1B] text-[#2C1E16]'
                        : 'border-transparent text-[#8B654B] hover:text-[#2C1E16]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {t.label}
                  </button>
                );
              })}
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {tab === 'card' && (
                <>
                  {/* Digital Stamp Card */}
                  <div className="rounded-2xl bg-[#2C1E16] text-[#FAF6F0] p-5 border border-[#4A2E1B]">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-xs text-[#D6C3B1]">{cafe.name}</p>
                        <h3 className="font-display text-xl font-semibold mt-0.5">
                          Digital CremaStamp Card
                        </h3>
                      </div>
                      <span className="font-mono text-sm font-semibold text-[#9CE3BC] tabular-nums">
                        {currentStamps} / {requiredStamps}
                      </span>
                    </div>

                    <div className="grid grid-cols-5 gap-2.5 mt-5">
                      {Array.from({ length: Math.min(requiredStamps, 15) }).map((_, idx) => {
                        const filled = idx < Math.min(currentStamps, requiredStamps);
                        return (
                          <div
                            key={idx}
                            className={`aspect-square rounded-xl flex items-center justify-center border transition-colors ${
                              filled
                                ? 'bg-[#2E6F4E] border-[#5FBD8B] text-white'
                                : 'bg-[#3E291C]/70 border-[#5B3E2B] text-[#8B654B]'
                            }`}
                          >
                            <Coffee className="w-5 h-5" />
                          </div>
                        );
                      })}
                    </div>

                    <p className="text-xs text-[#D6C3B1] mt-4">
                      {currentStamps >= requiredStamps
                        ? 'Reward unlocked! Show your digital card at the counter to redeem.'
                        : `${requiredStamps - currentStamps} more verified stamp${
                            requiredStamps - currentStamps === 1 ? '' : 's'
                          } to unlock your next gift.`}
                      {minPurchase > 0
                        ? ` Eligible purchases: ${formatMoney(minPurchase, sym)}+.`
                        : ''}
                    </p>
                  </div>

                  {/* Card Stats */}
                  <div className="grid grid-cols-3 gap-3">
                    <div className="bg-white border border-[#E8DFD3] rounded-xl p-3.5">
                      <p className="text-xs text-[#8B654B]">Active Stamps</p>
                      <p className="font-mono text-xl font-semibold text-[#2C1E16] mt-1 tabular-nums">
                        {currentStamps}
                      </p>
                    </div>
                    <div className="bg-white border border-[#E8DFD3] rounded-xl p-3.5">
                      <p className="text-xs text-[#8B654B]">Lifetime Earned</p>
                      <p className="font-mono text-xl font-semibold text-[#2C1E16] mt-1 tabular-nums">
                        {loyaltyCard?.totalStampsEarned || 0}
                      </p>
                    </div>
                    <div className="bg-white border border-[#E8DFD3] rounded-xl p-3.5">
                      <p className="text-xs text-[#8B654B]">Gifts Claimed</p>
                      <p className="font-mono text-xl font-semibold text-[#2E6F4E] mt-1 tabular-nums">
                        {loyaltyCard?.rewardsRedeemed || 0}
                      </p>
                    </div>
                  </div>

                  {/* Stamp History */}
                  {myStampHistory.length > 0 && (
                    <div className="bg-white border border-[#E8DFD3] rounded-xl p-4 space-y-2">
                      <p className="text-xs font-semibold text-[#6B472E]">Stamp Request History</p>
                      <div className="divide-y divide-[#F2EAE0]">
                        {myStampHistory.slice(0, 6).map((sh) => (
                          <div key={sh.id} className="py-2 flex items-center justify-between text-xs">
                            <div>
                              <p className="font-mono font-semibold text-[#2C1E16]">
                                {sh.orderNumber}
                              </p>
                              <p className="text-[#8B654B]">{formatDateTime(sh.requestedAt)}</p>
                            </div>
                            <span
                              className={`font-semibold capitalize ${
                                sh.status === 'approved'
                                  ? 'text-[#2E6F4E]'
                                  : sh.status === 'rejected'
                                  ? 'text-[#9B3426]'
                                  : 'text-[#B45309]'
                              }`}
                            >
                              {sh.status}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}

              {tab === 'orders' && (
                <div className="space-y-3">
                  {myOrders.length === 0 ? (
                    <div className="bg-white border border-[#E8DFD3] rounded-xl p-6 text-center text-sm text-[#6B472E]">
                      You haven’t placed an order at {cafe.name} yet.
                    </div>
                  ) : (
                    myOrders.map((ord) => {
                      const req = stampRequests.find((r) => r.orderId === ord.id);
                      const eligible = minPurchase <= 0 || ord.total >= minPurchase;
                      return (
                        <div
                          key={ord.id}
                          className="bg-white border border-[#E8DFD3] rounded-xl p-4 space-y-2.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div>
                              <p className="font-mono text-sm font-semibold text-[#2C1E16]">
                                {ord.orderNumber}
                              </p>
                              <p className="text-xs text-[#8B654B]">
                                {formatDateTime(ord.createdAt)} · {ord.status} · {ord.paymentMethod.toUpperCase()}
                              </p>
                            </div>
                            <p className="font-mono text-sm font-semibold text-[#2C1E16] tabular-nums">
                              {formatMoney(ord.total, sym)}
                            </p>
                          </div>
                          <p className="text-xs text-[#6B472E]">
                            {ord.items.map((i) => `${i.quantity}× ${i.name}`).join(', ')}
                          </p>
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => {
                                onTrackOrder(ord);
                                onClose();
                              }}
                              className="px-3 py-1.5 rounded-lg border border-[#E8DFD3] text-xs font-semibold text-[#4A2E1B] hover:bg-[#FAF6F0] cursor-pointer"
                            >
                              Track Live
                            </button>
                            <button
                              type="button"
                              onClick={() => downloadOrderBillPdf(ord, cafe, settings)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#E8DFD3] text-xs font-semibold text-[#4A2E1B] hover:bg-[#FAF6F0] cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5" />
                              Bill
                            </button>
                            {ord.status !== 'Cancelled' && (
                              ord.stampApproved ? (
                                <span className="text-xs font-semibold text-[#2E6F4E] ml-auto">
                                  ✓ Stamp Auto-Added
                                </span>
                              ) : eligible ? (
                                <span className="text-xs font-medium text-[#B45309] ml-auto">
                                  Stamp added on order approval
                                </span>
                              ) : (
                                <span className="text-[11px] text-[#8B654B] ml-auto">
                                  Min {formatMoney(minPurchase, sym)} for stamp
                                </span>
                              )
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {tab === 'rewards' && (
                <div className="space-y-4">
                  <div className="space-y-2.5">
                    <p className="text-xs font-semibold text-[#6B472E]">
                      Available Rewards at {cafe.name}
                    </p>
                    {rewards
                      .filter((r) => r.active)
                      .map((reward) => {
                        const unlocked = currentStamps >= reward.stampsRequired;
                        const pendingReq = myRedemptionRequests.find(
                          (rr) => rr.rewardId === reward.id && rr.status === 'pending'
                        );
                        return (
                          <div
                            key={reward.id}
                            className="bg-white border border-[#E8DFD3] rounded-xl p-4"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <p className="text-sm font-semibold text-[#2C1E16]">
                                  {reward.title}
                                </p>
                                <p className="text-xs text-[#6B472E] mt-0.5">
                                  {reward.description}
                                </p>
                              </div>
                              <span className="font-mono text-xs font-semibold text-[#4A2E1B] shrink-0 tabular-nums">
                                {reward.stampsRequired} stamps
                              </span>
                            </div>
                            <div className="mt-3 flex items-center justify-between gap-2">
                              <p
                                className={`text-xs font-medium ${
                                  pendingReq
                                    ? 'text-[#B45309]'
                                    : unlocked
                                    ? 'text-[#2E6F4E]'
                                    : 'text-[#8B654B]'
                                }`}
                              >
                                {pendingReq
                                  ? 'Gift requested — waiting for owner approval'
                                  : unlocked
                                  ? 'Unlocked! Request this gift now.'
                                  : `Need ${reward.stampsRequired - currentStamps} more stamp(s)`}
                              </p>
                              {unlocked && !pendingReq && (
                                <button
                                  type="button"
                                  disabled={requestingGiftId === reward.id}
                                  onClick={() => handleRequestGift(reward)}
                                  className="px-3 py-1.5 rounded-lg bg-[#2E6F4E] text-white text-xs font-semibold hover:bg-[#23593D] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                                >
                                  {requestingGiftId === reward.id ? 'Sending...' : 'Request Gift'}
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                  </div>

                  {myRedemptionRequests.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-xs font-semibold text-[#6B472E]">
                        Gift Request Status
                      </p>
                      {myRedemptionRequests.slice(0, 6).map((rr) => (
                        <div
                          key={rr.id}
                          className="bg-white border border-[#E8DFD3] rounded-xl p-3.5 flex items-center justify-between gap-3"
                        >
                          <div>
                            <p className="text-sm font-medium text-[#2C1E16]">{rr.rewardTitle}</p>
                            <p className="text-xs text-[#8B654B]">{formatDateTime(rr.requestedAt)}</p>
                          </div>
                          <span
                            className={`text-xs font-semibold capitalize ${
                              rr.status === 'approved'
                                ? 'text-[#2E6F4E]'
                                : rr.status === 'rejected'
                                ? 'text-[#9B3426]'
                                : 'text-[#B45309]'
                            }`}
                          >
                            {rr.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {myRedemptions.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-xs font-semibold text-[#6B472E]">
                        Gift Redemption History
                      </p>
                      {myRedemptions.map((red) => (
                        <div
                          key={red.id}
                          className="bg-white border border-[#E8DFD3] rounded-xl p-3.5 flex items-center justify-between gap-3"
                        >
                          <div>
                            <p className="text-sm font-medium text-[#2C1E16]">
                              {red.rewardTitle}
                            </p>
                            <p className="text-xs text-[#8B654B]">
                              {formatDateTime(red.redeemedAt)}
                            </p>
                          </div>
                          <span className="font-mono text-xs text-[#2E6F4E] font-semibold tabular-nums">
                            -{red.stampsUsed} stamps
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {tab === 'saved' && (
                <div className="space-y-2.5">
                  {savedCafes.length === 0 ? (
                    <div className="bg-white border border-[#E8DFD3] rounded-xl p-6 text-center text-sm text-[#6B472E]">
                      Tap the Save icon on any cafe menu to bookmark it here.
                    </div>
                  ) : (
                    savedCafes.map((saved) => (
                      <Link
                        key={saved.id}
                        to={`/cafe/${saved.id}`}
                        onClick={onClose}
                        className="flex items-center justify-between gap-3 bg-white border border-[#E8DFD3] rounded-xl p-3.5 hover:border-[#4A2E1B] transition-colors"
                      >
                        <div>
                          <p className="text-sm font-semibold text-[#2C1E16]">{saved.name}</p>
                          <p className="text-xs text-[#6B472E]">{saved.address}</p>
                        </div>
                        <span className="text-xs font-semibold text-[#2E6F4E] whitespace-nowrap">
                          Open Menu →
                        </span>
                      </Link>
                    ))
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
