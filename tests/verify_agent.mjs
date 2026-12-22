import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  loadPolicyData,
  validatePolicies,
  comparePartner,
  allianceOptions,
  cardSummary,
  computeAxisPortfolioCaps,
  simulateTransfer,
  optimizePortfolio,
  calculateNetYield,
  readReferenceDoc,
  getMemoryOverview,
  getBankMemoryDetail,
} from '../agent/pointsOptimizer.js';
import { runMathScript } from '../agent/mathSandbox.js';
import { isPrivateIp } from '../agent/webSearch.js';
import { seatsAeroVerifyNonstop, matchRoundtripPairs, extractRouteFromPrompt } from '../agent/seatsAero.js';
import { parseStructuredQuestions } from '../agent/agentEngine.js';
import { generateWithGemini } from '../agent/llmClient.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');

test('1. Policy store validation matches verified counts (33 partners, Axis 27, HSBC 20, HDFC 22)', () => {
  const data = loadPolicyData([]);
  const res = validatePolicies(data);
  assert.equal(res.ok, true, `Validation errors: ${res.errors.join('; ')}`);
  assert.equal(res.summary.masterCatalogPartners, 33);
  assert.equal(res.summary.airlines, 23);
  assert.equal(res.summary.hotels, 10);
});

test('2. Multi-bank optimizer applies HDFC -> Finnair Plus 1:1 Avios arbitrage automatically', () => {
  const data = loadPolicyData([]);
  const plan = optimizePortfolio(data, {
    targetPartner: 'Qatar Avios',
    targetMiles: 100000,
    holdings: [
      { bank: 'hdfc', card: 'infinia', points: 80000 },
      { bank: 'hsbc', card: 'travelone', points: 40000 },
      { bank: 'axis', card: 'atlas', points: 50000 },
    ],
  });
  assert.equal(plan.totalMilesGenerated, 100000);
  assert.equal(plan.shortfallMiles, 0);
  // Step 1: HSBC TravelOne 40K @ 1:1 (floor Rs 0.50/mi, expiring)
  // Step 2: HDFC Infinia 60K via Finnair Plus -> 1:1 Avios (floor Rs 1.00/mi, NOT 2:1 direct!)
  // Should NOT touch Axis Atlas (2:1 -> floor Rs 2.00/mi)
  assert.equal(plan.steps.length, 2);
  assert.equal(plan.steps[0].card, 'HSBC TravelOne');
  assert.equal(plan.steps[0].milesReceived, 40000);
  assert.equal(plan.steps[1].card, 'HDFC Infinia / Infinia Metal');
  assert.equal(plan.steps[1].isAviosArbitrage, true);
  assert.match(plan.steps[1].routePartner, /Finnair Plus/);
  assert.equal(plan.steps[1].milesReceived, 60000);
});

test('3. Axis Magnus for Burgundy Pre-2027 vs. Post-2027 (Jan 1 & Apr 1) deterministic revisions', () => {
  const data = loadPolicyData([]);

  const pre = simulateTransfer(data, {
    bank: 'axis',
    card: 'm4b',
    partner: 'aeroplan',
    points: 200000,
  });
  assert.equal(pre.ratio, '5:4');
  assert.equal(pre.partnerMilesReceived, 160000);
  assert.equal(pre.maxAllowedPointsNow, 200000);
  assert.ok(!pre.warnings.some((w) => w.includes('EXCEEDS CAP')));

  const post = simulateTransfer(data, {
    bank: 'axis',
    card: 'm4b',
    partner: 'aeroplan',
    points: 200000,
    effectiveDate: '2027-01-01',
  });
  assert.equal(post.ratio, '5:2');
  assert.equal(post.partnerMilesReceived, 80000);
  assert.equal(post.maxAllowedPointsNow, 150000);
  assert.ok(post.warnings.some((w) => w.includes('EXCEEDS CAP')));

  const postB = simulateTransfer(data, {
    bank: 'axis',
    card: 'm4b',
    partner: 'miles & more',
    points: 50000,
    effectiveDate: '2027-01-01',
  });
  assert.equal(postB.ratio, '5:3');
  assert.equal(postB.partnerMilesReceived, 30000);

  const aprClubbing = computeAxisPortfolioCaps(data, ['Magnus for Burgundy', 'Reserve'], {
    effectiveDate: '2027-04-01',
  });
  assert.equal(aprClubbing.stacks_across_currencies, false);
  assert.ok(aprClubbing.warnings.some((w) => w.includes('CANNOT be clubbed')));
});

test('4. Axis multi-card cap pooling (same currency vs cross currency) + M&M 3K min', () => {
  const data = loadPolicyData([]);
  const same = computeAxisPortfolioCaps(data, ['Burgundy Private', 'Magnus']);
  assert.equal(same.stacks_across_currencies, false);
  assert.equal(same.combined_units_total, 1500000);

  const cross = computeAxisPortfolioCaps(data, ['Reserve', 'Atlas']);
  assert.equal(cross.stacks_across_currencies, true);
  assert.equal(cross.combined_units_total, 650000);

  const mmBelowMin = simulateTransfer(data, {
    bank: 'axis',
    card: 'm4b',
    partner: 'miles & more',
    points: 1000,
  });
  assert.ok(mmBelowMin.warnings.some((w) => w.includes('BELOW MINIMUM')));
  assert.equal(mmBelowMin.minBankPointsRequired, 3750);
});

test('5. Dynamic learned card with STRUCTURED_POLICY_JSON integrates directly into optimizer', () => {
  const mockLearned = [
    {
      id: 'amex_1',
      bankName: 'American Express India',
      cardName: 'Amex Platinum Travel',
      sourceUrl: 'https://example.com/amex',
      summary:
        'Amex MR points transfer 2:1 to Aeroplan and 1:1 to Marriott.\n\n<!-- STRUCTURED_POLICY_JSON\n' +
        JSON.stringify({
          bankId: 'amex_india',
          cardId: 'platinum_travel',
          currency: 'AMEX_MR',
          portalFloorInr: 0.3,
          expiryYears: null,
          partnerRatios: {
            'Marriott Bonvoy': [1, 1],
            'Aeroplan (Air Canada)': [2, 1],
          },
        }) +
        '\n-->',
    },
  ];
  const data = loadPolicyData(mockLearned);
  const cmp = comparePartner(data, 'marriott');
  assert.ok(cmp.matches[0].routes.some((r) => r.card === 'Amex Platinum Travel' && r.ratio === '1:1'));
  const mem = getMemoryOverview(data, mockLearned);
  assert.equal(mem.banks.length, 4);
  const detail = getBankMemoryDetail(data, 'amex_india', mockLearned);
  assert.match(detail.markdown, /Marriott Bonvoy/);
});

test('6. Net yield calculator & reference doc loader', () => {
  const y = calculateNetYield({
    cashFareInr: 180000,
    awardTaxesInr: 9000,
    bankPointsUsed: 75000,
    partnerMiles: 75000,
    cardPortalFloorInr: 1.0,
  });
  assert.equal(y.effectiveInrPerBankPt, 2.28);
  assert.match(y.verdict.recommendation, /TRANSFER WINS/);

  const ref = readReferenceDoc('axis');
  assert.match(ref.content, /Magnus for Burgundy/);
  const al = allianceOptions(loadPolicyData([]), 'Star Alliance');
  assert.ok(al.count >= 9);
});

test('7. Sandboxed math script runs calculations safely & blocks unsafe globals', () => {
  const ok = runMathScript('const total = input.a + input.b; console.log("sum", total); return { total };', {
    a: 160000,
    b: 40000,
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.result.total, 200000);
  assert.equal(ok.logs[0], 'sum 200000');

  const blocked = runMathScript('return process.env;');
  assert.equal(blocked.ok, false);
  assert.match(blocked.error, /Blocked unsafe/);
});

test('8. SSRF IP validator blocks metadata/private IPs and allows public IPs', () => {
  assert.equal(isPrivateIp('127.0.0.1'), true);
  assert.equal(isPrivateIp('169.254.169.254'), true);
  assert.equal(isPrivateIp('10.1.2.3'), true);
  assert.equal(isPrivateIp('192.168.1.50'), true);
  assert.equal(isPrivateIp('::1'), true);
  assert.equal(isPrivateIp('8.8.8.8'), false);
});

test('9. Seats.aero 2-stage verifyNonstop filters codeshares/mixed-cabin/0-seat phantoms & matches round-trips', async () => {
  const origFetch = globalThis.fetch;
  const freshIso = new Date().toISOString();

  globalThis.fetch = async (urlStr) => {
    const u = String(urlStr);
    if (u.includes('/partnerapi/search')) {
      const isOut = u.includes('origin_airport=DEL%2CBOM');
      const isJal = u.includes('alaska');
      if (isJal) {
        return new Response(
          JSON.stringify({
            data: [
              {
                ID: 'jl_ret_789',
                Date: '2027-04-20',
                Source: 'alaska',
                JAvailable: true,
                JAirlines: 'JL',
                UpdatedAt: freshIso,
                Route: { OriginAirport: 'NRT', DestinationAirport: 'BLR', Source: 'alaska' },
              },
              {
                ID: 'jl_ret_788',
                Date: '2027-04-21',
                Source: 'alaska',
                JAvailable: true,
                JAirlines: 'JL',
                UpdatedAt: freshIso,
                Route: { OriginAirport: 'HND', DestinationAirport: 'DEL', Source: 'alaska' },
              },
            ],
          }),
          { status: 200, headers: { 'X-RateLimit-Remaining': '950' } }
        );
      }
      if (isOut) {
        return new Response(
          JSON.stringify({
            data: [
              {
                ID: 'ap_good',
                Date: '2027-04-11',
                Source: 'aeroplan',
                JAvailable: true,
                JAirlines: 'NH',
                UpdatedAt: freshIso,
                Route: { OriginAirport: 'BOM', DestinationAirport: 'NRT', Source: 'aeroplan' },
              },
              {
                ID: 'ua_good',
                Date: '2027-04-11',
                Source: 'united',
                JAvailable: true,
                JAirlines: 'NH',
                UpdatedAt: freshIso,
                Route: { OriginAirport: 'BOM', DestinationAirport: 'NRT', Source: 'united' },
              },
              {
                ID: 'ap_phantom_codeshare',
                Date: '2027-04-12',
                Source: 'aeroplan',
                JAvailable: true,
                JAirlines: 'NH,AI',
                UpdatedAt: freshIso,
                Route: { OriginAirport: 'DEL', DestinationAirport: 'HND', Source: 'aeroplan' },
              },
            ],
          }),
          { status: 200, headers: { 'X-RateLimit-Remaining': '980' } }
        );
      }
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    }

    if (u.includes('/trips/ap_good') || u.includes('/trips/ua_good')) {
      const isAp = u.includes('ap_good');
      return new Response(
        JSON.stringify({
          data: [
            {
              Cabin: 'business',
              Stops: 0,
              Carriers: 'NH',
              FlightNumbers: 'NH830',
              RemainingSeats: 1,
              MileageCost: isAp ? 75000 : 90000,
              TotalTaxes: 12000,
              TaxesCurrency: 'CAD',
              UpdatedAt: freshIso,
              AvailabilitySegments: [
                { FlightNumber: 'NH830', Cabin: 'business', AircraftName: 'Boeing 787-9' },
              ],
            },
          ],
        }),
        { status: 200, headers: { 'X-RateLimit-Remaining': '975' } }
      );
    }

    if (u.includes('/trips/ap_phantom_codeshare')) {
      return new Response(
        JSON.stringify({
          data: [
            // Codeshare AI358 (must be rejected for NH!)
            {
              Cabin: 'business',
              Stops: 0,
              Carriers: 'AI',
              FlightNumbers: 'AI358',
              RemainingSeats: 2,
              MileageCost: 75000,
              AvailabilitySegments: [{ FlightNumber: 'AI358', Cabin: 'business', AircraftName: 'Boeing 787-8' }],
            },
            // Mixed cabin NH (must be rejected!)
            {
              Cabin: 'business',
              Stops: 0,
              Carriers: 'NH',
              FlightNumbers: 'NH838',
              RemainingSeats: 1,
              MileageCost: 75000,
              AvailabilitySegments: [{ FlightNumber: 'NH838', Cabin: 'economy', AircraftName: 'Boeing 787-9' }],
            },
            // 0 seats phantom (must be rejected!)
            {
              Cabin: 'business',
              Stops: 0,
              Carriers: 'NH',
              FlightNumbers: 'NH838',
              RemainingSeats: 0,
              MileageCost: 75000,
              AvailabilitySegments: [{ FlightNumber: 'NH838', Cabin: 'business', AircraftName: 'Boeing 787-9' }],
            },
          ],
        }),
        { status: 200 }
      );
    }

    if (u.includes('/trips/jl_ret_789')) {
      return new Response(
        JSON.stringify({
          data: [
            {
              Cabin: 'business',
              Stops: 0,
              Carriers: 'JL',
              FlightNumbers: 'JL753',
              RemainingSeats: 2,
              MileageCost: 60000,
              TotalTaxes: 5500,
              TaxesCurrency: 'USD',
              UpdatedAt: freshIso,
              AvailabilitySegments: [{ FlightNumber: 'JL753', Cabin: 'business', AircraftName: 'Boeing 787-9' }],
            },
          ],
        }),
        { status: 200 }
      );
    }

    if (u.includes('/trips/jl_ret_788')) {
      return new Response(
        JSON.stringify({
          data: [
            {
              Cabin: 'business',
              Stops: 0,
              Carriers: 'JL',
              FlightNumbers: 'JL39',
              RemainingSeats: 2,
              MileageCost: 60000,
              TotalTaxes: 5500,
              TaxesCurrency: 'USD',
              UpdatedAt: freshIso,
              AvailabilitySegments: [{ FlightNumber: 'JL39', Cabin: 'business', AircraftName: 'Boeing 787-8' }],
            },
          ],
        }),
        { status: 200 }
      );
    }
    throw new Error(`Unexpected URL: ${u}`);
  };

  try {
    const anaOut = await seatsAeroVerifyNonstop({
      origin: 'DEL,BOM',
      dest: 'HND,NRT',
      startDate: '2027-04-01',
      endDate: '2027-04-30',
      cabin: 'business',
      carrier: 'NH',
      sources: 'aeroplan,united',
      direction: 'outbound',
      apiKey: 'pro_test_key',
    });

    assert.equal(anaOut.outbound.length, 2, 'Only the 2 real NH830 seats (Aeroplan + United) should pass');
    assert.match(anaOut.formattedMarkdown, /\*\*11\*\*\*/, 'Dual-confirmed fresh date should be bolded with asterisk');

    const jalRet = await seatsAeroVerifyNonstop({
      origin: 'DEL,BLR',
      dest: 'HND,NRT',
      startDate: '2027-04-01',
      endDate: '2027-04-30',
      cabin: 'business',
      carrier: 'JL',
      sources: 'alaska',
      direction: 'return',
      aircraftFilter: '787-9',
      apiKey: 'pro_test_key',
    });
    assert.equal(jalRet.return.length, 1, '787-8 recliner must be filtered out when aircraftFilter=787-9');
    assert.equal(jalRet.return[0].flight, 'JL753');

    const pairs = matchRoundtripPairs({
      outboundFlights: anaOut.outbound,
      returnFlights: jalRet.return,
      minDays: 9,
      maxDays: 10,
    });
    assert.equal(pairs.totalMatchedPairs, 2);
    assert.equal(pairs.pairs[0].tripLengthDays, 9);
    assert.equal(pairs.pairs[0].outboundFlight, 'NH830');
    assert.equal(pairs.pairs[0].returnFlight, 'JL753');
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('10. Multi-hop Gemini ReAct loop handles thinking parts, preserves thoughtSignature, executes tools & parses <ui-questions>', async () => {
  const origFetch = globalThis.fetch;
  let callNum = 0;
  let secondCallBody = null;
  const events = [];

  globalThis.fetch = async (_url, opts) => {
    callNum++;
    const body = JSON.parse(opts.body);
    if (callNum === 1) {
      assert.ok(body.tools?.[0]?.functionDeclarations?.length >= 14, 'All 14+ tools must be declared');
      assert.ok(body.generationConfig?.thinkingConfig?.thinkingBudget > 0, 'Extended thinking should be enabled');
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                role: 'model',
                parts: [
                  { thought: true, text: 'Internal chain of thought: I should call optimize_portfolio first.' },
                  {
                    thoughtSignature: 'sig_xyz_999',
                    functionCall: {
                      name: 'optimize_portfolio',
                      args: {
                        targetPartner: 'Qatar Avios',
                        targetMiles: 100000,
                        holdings: [
                          { bank: 'hdfc', card: 'infinia', points: 80000 },
                          { bank: 'hsbc', card: 'travelone', points: 40000 },
                        ],
                      },
                    },
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 }
      );
    }

    secondCallBody = body;
    return new Response(
      JSON.stringify({
        candidates: [
          {
            content: {
              role: 'model',
              parts: [
                { thought: true, text: 'Internal thought: Finnair arbitrage worked cleanly.' },
                {
                  text:
                    '### Bottom-Line Recommendation\nRoute **40,000 HSBC TravelOne** + **60,000 HDFC Infinia via Finnair Plus**.\n\n' +
                    '<ui-questions>[{"id":"dates","question":"Target travel month?","options":["April","May"]}]</ui-questions>',
                },
              ],
            },
          },
        ],
      }),
      { status: 200 }
    );
  };

  try {
    const res = await generateWithGemini({
      prompt: 'How do I get 100K Qatar Avios from 80K Infinia and 40K TravelOne?',
      geminiApiKey: 'test_key',
      preferredModel: 'gemini-4-neon',
      onEvent: (t, p) => events.push({ t, p }),
    });

    assert.equal(callNum, 2);
    assert.equal(res.model, 'gemini-4-neon');
    assert.equal(res.toolCalls.length, 1);
    assert.equal(res.toolCalls[0].name, 'optimize_portfolio');
    assert.equal(res.toolCalls[0].ok, true);

    // Ensure thoughtSignature was preserved on the model turn sent back in Round 2!
    const modelTurn = secondCallBody.contents.find((c) => c.role === 'model');
    assert.equal(modelTurn.parts[1].thoughtSignature, 'sig_xyz_999');

    // Ensure tool response passed the real deterministic Finnair arbitrage result back to Gemini!
    const toolTurn = secondCallBody.contents[secondCallBody.contents.length - 1];
    const fnResp = toolTurn.parts[0].functionResponse.response.result;
    assert.equal(fnResp.steps[1].isAviosArbitrage, true);

    // Ensure thought text did NOT leak into visible output!
    assert.ok(!res.text.includes('Internal thought'));
    assert.match(res.text, /Finnair Plus/);

    // Ensure <ui-questions> parses cleanly
    const qs = parseStructuredQuestions(res.text);
    assert.equal(qs.length, 1);
    assert.equal(qs[0].id, 'dates');

    // Ensure SSE events fired
    assert.ok(events.some((e) => e.t === 'tool_start'));
    assert.ok(events.some((e) => e.t === 'tool_done'));
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('11. Route extraction handles multi-airport hubs & App.jsx sends X-Gemini-Model unconditionally', () => {
  const r = extractRouteFromPrompt('Fly from India to Tokyo in Business');
  assert.deepEqual(r, { origin: 'DEL,BOM,BLR', destination: 'HND,NRT' });

  const appSrc = fs.readFileSync(path.join(REPO_ROOT, 'src', 'App.jsx'), 'utf8');
  assert.match(appSrc, /'X-Gemini-Model':\s*geminiModel/, 'X-Gemini-Model must be sent unconditionally');
  assert.match(appSrc, /\/api\/agent\/chat\/stream/, 'UI must use SSE streaming endpoint');
  assert.match(appSrc, /<ui-questions>/, 'UI must parse <ui-questions> chips');
});
