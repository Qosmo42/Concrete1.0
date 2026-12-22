import React, { useEffect, useState } from 'react';
import { Award, Check, Gift, Plus, Trash2, X } from 'lucide-react';
import type {
  CafeSettings,
  LoyaltyCard,
  LoyaltyReward,
  RedemptionRecord,
  RedemptionRequest,
  StampRequest,
} from '../../types/models';
import {
  dbHelpers,
  generateId,
  patchDocument,
  redeemLoyaltyReward,
  reviewRedemptionRequest,
  reviewStampRequest,
} from '../../services/database';
import { formatDateTime, formatMoney } from '../../lib/formatters';

interface OwnerLoyaltyPanelProps {
  cafeId: string;
  settings: CafeSettings;
  stampRequests: StampRequest[];
  loyaltyCards: LoyaltyCard[];
  rewards: LoyaltyReward[];
  redemptions: RedemptionRecord[];
  redemptionRequests: RedemptionRequest[];
  onToast: (msg: string, type?: 'success' | 'error') => void;
}

export const OwnerLoyaltyPanel: React.FC<OwnerLoyaltyPanelProps> = ({
  cafeId,
  settings,
  stampRequests,
  loyaltyCards,
  rewards,
  redemptions,
  redemptionRequests,
  onToast,
}) => {
  const sym = settings.currencySymbol || '₹';
  const [stampsReqSetting, setStampsReqSetting] = useState(
    String(settings.stampsRequiredForReward || 5)
  );
  const [minPurchaseSetting, setMinPurchaseSetting] = useState(
    String(settings.minPurchaseForStamp ?? 200)
  );
  const [cardFilter, setCardFilter] = useState<'all' | 'completed'>('all');
  const [rewardTitle, setRewardTitle] = useState('');
  const [rewardDesc, setRewardDesc] = useState('');
  const [rewardStamps, setRewardStamps] = useState('5');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [optimisticGiftStatus, setOptimisticGiftStatus] = useState<
    Record<string, 'approved' | 'rejected'>
  >({});

  useEffect(() => {
    setStampsReqSetting(String(settings.stampsRequiredForReward || 5));
    setMinPurchaseSetting(String(settings.minPurchaseForStamp ?? 0));
  }, [settings.stampsRequiredForReward, settings.minPurchaseForStamp]);

  const pendingGiftRequests = redemptionRequests
    .filter((r) => r.status === 'pending' && !optimisticGiftStatus[r.id])
    .sort((a, b) => b.requestedAt.localeCompare(a.requestedAt));

  const pendingRequests = stampRequests
    .filter((r) => r.status === 'pending')
    .sort((a, b) => b.requestedAt.localeCompare(a.requestedAt));

  const reviewedRequests = stampRequests
    .filter((r) => r.status !== 'pending')
    .sort((a, b) => (b.reviewedAt || b.requestedAt).localeCompare(a.reviewedAt || a.requestedAt));

  const stampGoal = settings.stampsRequiredForReward || 5;
  const visibleCards =
    cardFilter === 'completed'
      ? loyaltyCards.filter((c) => c.stamps >= stampGoal)
      : loyaltyCards;

  const handleUpdateStampGoal = async () => {
    const val = Math.max(1, Number(stampsReqSetting) || 5);
    const minAmt = Math.max(0, Number(minPurchaseSetting) || 0);
    await patchDocument('cafeSettings', settings.id, {
      stampsRequiredForReward: val,
      minPurchaseForStamp: minAmt,
    });
    onToast(`Loyalty rules updated: ${val} stamps goal, min order ${formatMoney(minAmt, sym)}.`);
  };

  const handleReviewStamp = async (req: StampRequest, decision: 'approved' | 'rejected') => {
    setBusyId(req.id);
    try {
      await reviewStampRequest(req, decision);
      onToast(
        decision === 'approved'
          ? `Approved 1 stamp for ${req.customerName} (Order ${req.orderNumber}).`
          : `Rejected stamp request for Order ${req.orderNumber}.`
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Action failed', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleReviewGift = async (req: RedemptionRequest, decision: 'approved' | 'rejected') => {
    setOptimisticGiftStatus((prev) => ({ ...prev, [req.id]: decision }));
    setBusyId(req.id);
    try {
      await reviewRedemptionRequest(req, decision);
      onToast(
        decision === 'approved'
          ? `Approved "${req.rewardTitle}" for @${req.customerUsername} (-${req.stampsRequired} stamps).`
          : `Rejected gift request for @${req.customerUsername}.`
      );
    } catch (err) {
      setOptimisticGiftStatus((prev) => {
        const copy = { ...prev };
        delete copy[req.id];
        return copy;
      });
      onToast(err instanceof Error ? err.message : 'Gift approval failed', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleAddReward = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rewardTitle.trim()) return;
    const reward: LoyaltyReward = {
      id: generateId('rew'),
      cafeId,
      title: rewardTitle.trim(),
      description: rewardDesc.trim() || 'Redeemable on your next visit.',
      stampsRequired: Math.max(1, Number(rewardStamps) || 5),
      active: true,
      createdAt: new Date().toISOString(),
    };
    await dbHelpers.saveReward(reward);
    setRewardTitle('');
    setRewardDesc('');
    onToast(`Created loyalty gift "${reward.title}".`);
  };

  const handleRedeemForCustomer = async (card: LoyaltyCard, reward: LoyaltyReward) => {
    setBusyId(`${card.id}_${reward.id}`);
    try {
      await redeemLoyaltyReward(card, reward);
      onToast(`Redeemed "${reward.title}" for ${card.customerName}!`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Redemption failed', 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Minimum Amount & Stamps Configuration */}
      <div className="bg-white border border-[#E8DFD3] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="font-display text-lg font-semibold text-[#2C1E16]">
            Auto-Stamp Rules & Minimum Bill Amount
          </h3>
          <p className="text-xs text-[#8B654B]">
            Whenever you approve an order at or above the Minimum Bill Amount, 1 stamp is automatically added to the customer’s username card.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5">
            <label className="text-xs font-semibold text-[#2E6F4E]">Min bill for stamp ({sym}):</label>
            <input
              type="number"
              min={0}
              value={minPurchaseSetting}
              onChange={(e) => setMinPurchaseSetting(e.target.value)}
              className="w-24 rounded-lg border border-[#CFE4D7] px-2.5 py-1.5 text-sm font-mono tabular-nums"
            />
          </div>
          <div className="flex items-center gap-1.5">
            <label className="text-xs font-semibold text-[#6B472E]">Stamps/reward:</label>
            <input
              type="number"
              min={1}
              max={20}
              value={stampsReqSetting}
              onChange={(e) => setStampsReqSetting(e.target.value)}
              className="w-16 rounded-lg border border-[#E8DFD3] px-2.5 py-1.5 text-sm font-mono tabular-nums"
            />
          </div>
          <button
            type="button"
            onClick={handleUpdateStampGoal}
            className="px-3.5 py-2 rounded-lg bg-[#4A2E1B] text-[#FAF6F0] text-xs font-semibold cursor-pointer"
          >
            Save Rules
          </button>
        </div>
      </div>

      {/* Pending Gift Redemption Requests (Customer requests -> Owner approves) */}
      <div className="bg-white border border-[#CFE4D7] rounded-xl overflow-hidden">
        <div className="px-5 py-4 bg-[#F3F9F5] border-b border-[#CFE4D7] flex items-center justify-between">
          <div>
            <h3 className="font-display text-lg font-semibold text-[#23593D]">
              Pending Gift Redemption Requests ({pendingGiftRequests.length})
            </h3>
            <p className="text-xs text-[#2E6F4E]">
              Customers request unlocked gifts from their loyalty card. Approve to deduct stamps & hand over the gift.
            </p>
          </div>
        </div>
        {pendingGiftRequests.length === 0 ? (
          <p className="p-6 text-sm text-[#8B654B] text-center">
            No pending gift requests right now.
          </p>
        ) : (
          <div className="divide-y divide-[#F2EAE0]">
            {pendingGiftRequests.map((req) => (
              <div
                key={req.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <p className="text-sm font-semibold text-[#2C1E16]">
                    {req.customerName}{' '}
                    <span className="font-mono text-[#2E6F4E]">(@{req.customerUsername})</span>
                  </p>
                  <p className="text-xs text-[#6B472E]">
                    Requests gift: <strong>{req.rewardTitle}</strong> ({req.stampsRequired} stamps) ·{' '}
                    {formatDateTime(req.requestedAt)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busyId === req.id}
                    onClick={() => handleReviewGift(req, 'approved')}
                    className="inline-flex items-center gap-1 px-3.5 py-2 rounded-lg bg-[#2E6F4E] text-white text-xs font-semibold hover:bg-[#23593D] cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Approve Gift
                  </button>
                  <button
                    type="button"
                    disabled={busyId === req.id}
                    onClick={() => handleReviewGift(req, 'rejected')}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-[#E7B8B2] text-[#9B3426] text-xs font-semibold hover:bg-[#FFF5F5] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Legacy Pending Stamp Requests (shown only if any old ones exist) */}
      {pendingRequests.length > 0 && (
        <div className="bg-white border border-[#E8DFD3] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E8DFD3]">
            <h3 className="font-display text-base font-semibold text-[#2C1E16]">
              Pending Legacy Stamp Requests ({pendingRequests.length})
            </h3>
          </div>
          <div className="divide-y divide-[#F2EAE0]">
            {pendingRequests.map((req) => (
              <div
                key={req.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <p className="text-sm font-semibold text-[#2C1E16]">
                    {req.customerName}
                    {req.customerUsername ? (
                      <span className="font-mono text-[#2E6F4E]"> (@{req.customerUsername})</span>
                    ) : null}
                  </p>
                  <p className="text-xs text-[#6B472E]">
                    Order <span className="font-mono font-semibold">{req.orderNumber}</span> ·{' '}
                    {formatMoney(req.orderTotal, sym)} · {formatDateTime(req.requestedAt)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busyId === req.id}
                    onClick={() => handleReviewStamp(req, 'approved')}
                    className="inline-flex items-center gap-1 px-3.5 py-2 rounded-lg bg-[#2E6F4E] text-white text-xs font-semibold cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Approve
                  </button>
                  <button
                    type="button"
                    disabled={busyId === req.id}
                    onClick={() => handleReviewStamp(req, 'rejected')}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-[#E7B8B2] text-[#9B3426] text-xs font-semibold cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Customer Loyalty Cards + Redeem Gifts */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-7 bg-white border border-[#E8DFD3] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E8DFD3] flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-lg font-semibold text-[#2C1E16]">
              Customer Loyalty Cards ({visibleCards.length})
            </h3>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => setCardFilter('all')}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                  cardFilter === 'all'
                    ? 'bg-[#4A2E1B] text-[#FAF6F0]'
                    : 'bg-[#FAF6F0] text-[#6B472E]'
                }`}
              >
                All ({loyaltyCards.length})
              </button>
              <button
                type="button"
                onClick={() => setCardFilter('completed')}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                  cardFilter === 'completed'
                    ? 'bg-[#2E6F4E] text-white'
                    : 'bg-[#FAF6F0] text-[#6B472E]'
                }`}
              >
                Completed ({loyaltyCards.filter((c) => c.stamps >= stampGoal).length})
              </button>
            </div>
          </div>
          <div className="divide-y divide-[#F2EAE0]">
            {visibleCards.length === 0 ? (
              <p className="p-6 text-sm text-[#8B654B] text-center">
                No loyalty cards match this filter yet.
              </p>
            ) : (
              visibleCards.map((card) => {
                const eligibleRewards = rewards.filter(
                  (r) => r.active && card.stamps >= r.stampsRequired
                );
                return (
                  <div key={card.id} className="p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <Award className="w-5 h-5 text-[#2E6F4E] shrink-0" />
                        <div>
                          <p className="text-sm font-semibold text-[#2C1E16]">
                            {card.customerName}
                            {card.customerUsername ? (
                              <span className="font-mono text-xs text-[#2E6F4E]">
                                {' '}
                                (@{card.customerUsername})
                              </span>
                            ) : null}
                          </p>
                          <p className="text-xs text-[#8B654B]">
                            {card.totalStampsEarned} total stamps earned · {card.rewardsRedeemed} gifts redeemed
                          </p>
                        </div>
                      </div>
                      <span className="font-mono text-sm font-semibold text-[#2E6F4E] tabular-nums">
                        {card.stamps} stamps
                      </span>
                    </div>

                    {eligibleRewards.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {eligibleRewards.map((rew) => (
                          <button
                            key={rew.id}
                            type="button"
                            disabled={busyId === `${card.id}_${rew.id}`}
                            onClick={() => handleRedeemForCustomer(card, rew)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E8F3EC] text-[#23593D] text-xs font-semibold hover:bg-[#D4EBD9] cursor-pointer"
                          >
                            <Gift className="w-3.5 h-3.5" />
                            Redeem: {rew.title} ({rew.stampsRequired} stamps)
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Manage Gifts & Rewards */}
        <div className="xl:col-span-5 space-y-5">
          <div className="bg-white border border-[#E8DFD3] rounded-xl p-5 space-y-3">
            <h3 className="font-display text-lg font-semibold text-[#2C1E16]">
              Loyalty Gifts ({rewards.length})
            </h3>
            <div className="divide-y divide-[#F2EAE0]">
              {rewards.map((rew) => (
                <div key={rew.id} className="py-2.5 flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-[#2C1E16]">{rew.title}</p>
                    <p className="text-xs text-[#6B472E]">
                      {rew.stampsRequired} stamps · {rew.description}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => dbHelpers.deleteReward(rew.id)}
                    className="p-1.5 text-[#9B3426] hover:bg-[#FFF5F5] rounded-lg cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <form
              onSubmit={handleAddReward}
              className="pt-3 border-t border-[#F2EAE0] space-y-2.5"
            >
              <p className="text-xs font-semibold text-[#6B472E]">Create New Gift</p>
              <input
                type="text"
                required
                value={rewardTitle}
                onChange={(e) => setRewardTitle(e.target.value)}
                placeholder="Gift title (e.g., Free Cold Brew)"
                className="w-full rounded-lg border border-[#E8DFD3] px-3 py-2 text-xs"
              />
              <input
                type="text"
                value={rewardDesc}
                onChange={(e) => setRewardDesc(e.target.value)}
                placeholder="Short description"
                className="w-full rounded-lg border border-[#E8DFD3] px-3 py-2 text-xs"
              />
              <div className="flex gap-2">
                <input
                  type="number"
                  min={1}
                  required
                  value={rewardStamps}
                  onChange={(e) => setRewardStamps(e.target.value)}
                  placeholder="Stamps"
                  className="w-24 rounded-lg border border-[#E8DFD3] px-3 py-2 text-xs font-mono"
                />
                <button
                  type="submit"
                  className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-lg bg-[#4A2E1B] text-[#FAF6F0] text-xs font-semibold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Gift
                </button>
              </div>
            </form>
          </div>

          {/* Redemption Log */}
          {redemptions.length > 0 && (
            <div className="bg-white border border-[#E8DFD3] rounded-xl p-5">
              <h4 className="font-display text-base font-semibold text-[#2C1E16] mb-3">
                Recent Gift Redemptions
              </h4>
              <div className="divide-y divide-[#F2EAE0] text-xs">
                {redemptions.slice(0, 8).map((r) => (
                  <div key={r.id} className="py-2 flex items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-[#2C1E16]">{r.customerName}</p>
                      <p className="text-[#6B472E]">
                        {r.rewardTitle} · {formatDateTime(r.redeemedAt)}
                      </p>
                    </div>
                    <span className="font-mono text-[#2E6F4E] font-semibold">
                      -{r.stampsUsed}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
          {/* Stamp Request History Log */}
          {reviewedRequests.length > 0 && (
            <div className="bg-white border border-[#E8DFD3] rounded-xl p-5">
              <h4 className="font-display text-base font-semibold text-[#2C1E16] mb-3">
                Stamp Verification History
              </h4>
              <div className="divide-y divide-[#F2EAE0] text-xs">
                {reviewedRequests.slice(0, 10).map((req) => (
                  <div key={req.id} className="py-2 flex items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-[#2C1E16]">
                        {req.customerName}
                        {req.customerUsername ? ` (@${req.customerUsername})` : ''} · {req.orderNumber}
                      </p>
                      <p className="text-[#8B654B]">
                        {formatDateTime(req.reviewedAt || req.requestedAt)}
                      </p>
                    </div>
                    <span
                      className={`font-semibold capitalize ${
                        req.status === 'approved' ? 'text-[#2E6F4E]' : 'text-[#9B3426]'
                      }`}
                    >
                      {req.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
