import { FINANCE_DOCUMENTS, FINANCE_FAQS, HOME_FAQS } from '../data/showroom.ts';
import { fetchBookedSlotsForDate, type StoredShowroomInfo } from './firebase.ts';
import { calculateEmi, formatCurrency, getDefaultChatEndpoint } from './utils.ts';
import type { Car, ChatActionLink, ChatMessage, VehicleStatus } from '../types/index.ts';

const SHOWROOM_SLOTS = [
  '10:00 AM',
  '11:00 AM',
  '12:00 PM',
  '1:00 PM',
  '2:00 PM',
  '3:00 PM',
  '4:00 PM',
  '5:00 PM',
];

export interface AssistantContextData {
  allCars: Car[];
  showroomInfo: Omit<StoredShowroomInfo, 'updatedAt'>;
  getEffectiveStatus: (car: Car) => VehicleStatus;
}

export interface AssistantReply {
  content: string;
  links: ChatActionLink[];
  source: 'n8n' | 'database';
  toolUsed?: string;
}

export async function askShowroomAssistant(
  userText: string,
  history: ChatMessage[],
  ctx: AssistantContextData,
): Promise<AssistantReply> {
  const trimmed = userText.trim();
  const endpoint = getDefaultChatEndpoint();

  // If the user configured VITE_CHAT_ENDPOINT (e.g., n8n Auto-vista-mcp-client webhook), use it first.
  if (endpoint) {
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: trimmed,
          history: history.slice(-8).map((m) => ({ role: m.role, content: m.content })),
          context: {
            totalCars: ctx.allCars.length,
            showroomName: ctx.showroomInfo.name,
            hoursWeekday: ctx.showroomInfo.hoursWeekday,
            hoursSunday: ctx.showroomInfo.hoursSunday,
          },
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          reply?: string;
          message?: string;
          output?: string;
          links?: ChatActionLink[];
        };
        const reply =
          typeof data.reply === 'string'
            ? data.reply
            : typeof data.message === 'string'
              ? data.message
              : typeof data.output === 'string'
                ? data.output
                : '';
        if (reply.trim()) {
          return {
            content: reply.trim(),
            links: Array.isArray(data.links) ? data.links : [],
            source: 'n8n',
            toolUsed: 'n8n MCP Agent',
          };
        }
      }
    } catch {
      // Fall through cleanly to live Firestore database reader
    }
  }

  return runDatabaseAssistant(trimmed, ctx);
}

function formatCarLine(car: Car, status: VehicleStatus): string {
  return `${car.id} · ${car.year} ${car.make} ${car.model} (${formatCurrency(car.price)}, ${car.mileage.toLocaleString('en-US')} mi, ${car.fuel}, ${car.color}, ${status})`;
}

async function runDatabaseAssistant(
  userText: string,
  ctx: AssistantContextData,
): Promise<AssistantReply> {
  const lower = userText.toLowerCase();
  const { allCars, showroomInfo, getEffectiveStatus } = ctx;

  // 1. Showroom timings, hours, open/close
  if (
    /\b(time|timing|timings|hours|open|opening|close|closing|schedule|weekend|sunday|monday|saturday)\b/.test(
      lower,
    )
  ) {
    return {
      source: 'database',
      toolUsed: 'get_showroom_info',
      content: `${showroomInfo.name} Showroom Hours:\n• ${showroomInfo.hoursWeekday}\n• ${showroomInfo.hoursSunday}\n\nLocation: ${showroomInfo.address}\nPhone: ${showroomInfo.phone}\nEmail: ${showroomInfo.email}`,
      links: [
        { label: 'Book a Test Drive', href: '/test-drive' },
        { label: 'Showroom Info & Contact', href: '/contact' },
        { label: 'MCP Services', href: '/services' },
      ],
    };
  }

  // 2. Showroom location, phone, email, WhatsApp, contact
  if (
    /\b(address|location|where|directions|visit|map|phone|call|number|email|whatsapp|contact|reach)\b/.test(
      lower,
    )
  ) {
    return {
      source: 'database',
      toolUsed: 'get_showroom_info',
      content: `You can visit or contact ${showroomInfo.name} directly:\n• Address: ${showroomInfo.address}\n• Phone: ${showroomInfo.phone}\n• WhatsApp: ${showroomInfo.whatsapp || showroomInfo.phone}\n• Email: ${showroomInfo.email}\n• Hours: ${showroomInfo.hoursWeekday} · ${showroomInfo.hoursSunday}`,
      links: [
        { label: 'Open Contact Page', href: '/contact' },
        { label: 'Book a Test Drive', href: '/test-drive' },
      ],
    };
  }

  // 3. Policies: return guarantee, warranty, 210-point inspection, delivery, trade-in
  if (
    /\b(return|refund|exchange|guarantee|warranty|inspection|210|deliver|delivery|shipping|transport|trade|trade-in)\b/.test(
      lower,
    )
  ) {
    const parts: string[] = [];
    if (/return|refund|exchange|guarantee/.test(lower)) {
      parts.push(`Return Guarantee: ${showroomInfo.returnPolicy}`);
    }
    if (/inspection|210|warranty|certified/.test(lower)) {
      parts.push(`Inspection: ${showroomInfo.inspectionSummary}`);
    }
    if (/deliver|shipping|transport|trade/.test(lower)) {
      parts.push(`Delivery & Trade-Ins: ${showroomInfo.deliveryPolicy}`);
    }
    if (parts.length === 0) {
      parts.push(
        `Inspection: ${showroomInfo.inspectionSummary}`,
        `Return Guarantee: ${showroomInfo.returnPolicy}`,
        `Delivery: ${showroomInfo.deliveryPolicy}`,
      );
    }
    return {
      source: 'database',
      toolUsed: 'get_showroom_info',
      content: parts.join('\n\n'),
      links: [
        { label: 'Read All FAQs', href: '/contact#faq' },
        { label: 'Browse Certified Cars', href: '/cars' },
      ],
    };
  }

  // 4. Required financing documents
  if (/\b(document|documents|paperwork|papers|id|proof|income|license|binder)\b/.test(lower)) {
    const list = FINANCE_DOCUMENTS.map((d) => `• ${d.title}: ${d.detail}`).join('\n');
    return {
      source: 'database',
      toolUsed: 'get_showroom_info',
      content: `Documents needed for financing at ${showroomInfo.name}:\n${list}`,
      links: [
        { label: 'Open Finance Page', href: '/finance#documents' },
        { label: 'Book a Test Drive', href: '/test-drive' },
      ],
    };
  }

  // 5. Live Calendar Availability (`check_test_drive`)
  if (/\b(availability|available slot|open slot|slots|calendar)\b/.test(lower)) {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const dateStr = tomorrow.toISOString().split('T')[0];
    const idMatch = userText.match(/AV-\d{3}/i);
    const matchedByName = allCars.find((c) => lower.includes(c.model.toLowerCase()));
    const targetCar = idMatch
      ? allCars.find((c) => c.id.toUpperCase() === idMatch[0].toUpperCase())
      : matchedByName ?? allCars.find((c) => getEffectiveStatus(c) === 'Available') ?? allCars[0];
    const carId = targetCar?.id ?? 'AV-002';

    try {
      const [apiRes, firestoreBooked] = await Promise.all([
        fetch(
          `/api/availability?date=${encodeURIComponent(dateStr)}&carId=${encodeURIComponent(carId)}`,
        ).then((r) => (r.ok ? r.json() : null)),
        fetchBookedSlotsForDate(carId, dateStr).catch(() => new Set<string>()),
      ]);
      const baseSlots: string[] =
        apiRes && Array.isArray(apiRes.slots)
          ? (apiRes.slots as { slot: string; available: boolean }[])
              .filter((s) => s.available)
              .map((s) => s.slot)
          : SHOWROOM_SLOTS;
      const openSlots = baseSlots.filter((s) => !firestoreBooked.has(s));

      return {
        source: 'database',
        toolUsed: 'check_test_drive',
        content:
          openSlots.length > 0
            ? `Open test drive slots for ${carId}${targetCar ? ` (${targetCar.make} ${targetCar.model})` : ''} tomorrow (${dateStr}):\n${openSlots.join(', ')}.`
            : `All slots for ${carId} tomorrow (${dateStr}) are currently booked. Try another date on the booking page.`,
        links: [
          { label: `Book ${carId}`, href: `/test-drive?car=${carId}` },
          { label: 'Check Availability Tool', href: '/services' },
        ],
      };
    } catch {
      // fall through
    }
  }

  // 6. Specific Car ID lookup (`AV-001`, `AV-021`, etc.)
  const carIdMatch = userText.match(/\bAV-\d{2,4}\b/i);
  if (carIdMatch) {
    const found = allCars.find((c) => c.id.toUpperCase() === carIdMatch[0].toUpperCase());
    if (found) {
      const status = getEffectiveStatus(found);
      const emi = calculateEmi(found.price, Math.round(found.price * 0.2), 6.49, 60);
      return {
        source: 'database',
        toolUsed: 'search_inventory',
        content: `${formatCarLine(found, status)}\n• Body / Transmission: ${found.bodyType} · ${found.transmission}\n• Estimated EMI (20% down, 60 mo @ 6.49%): ${formatCurrency(emi.monthlyPayment)}/month`,
        links: [
          { label: `View ${found.make} ${found.model}`, href: `/cars/${found.id}` },
          ...(status !== 'Sold' ? [{ label: `Book ${found.id}`, href: `/test-drive?car=${found.id}` }] : []),
          { label: 'Calculate EMI', href: `/finance` },
        ],
      };
    }
    return {
      source: 'database',
      toolUsed: 'search_inventory',
      content: `I couldn't find vehicle ID ${carIdMatch[0].toUpperCase()} in the live inventory (${allCars.length} vehicles currently listed).`,
      links: [{ label: 'Browse All Cars', href: '/cars' }],
    };
  }

  // 7. Web Market Research (`web_search`)
  if (/\b(search|review|reviews|research|reliability|compare online)\b/.test(lower)) {
    const cleaned = userText.replace(/^(search|research)\s+/i, '').trim();
    try {
      const res = await fetch('/api/research', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: cleaned || userText }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          summary: string;
          relatedCars: { id: string; make: string; model: string }[];
        };
        return {
          source: 'database',
          toolUsed: 'web_search',
          content: data.summary,
          links: [
            ...(data.relatedCars ?? []).slice(0, 2).map((c) => ({
              label: `View ${c.make} ${c.model}`,
              href: `/cars/${c.id}`,
            })),
            { label: 'Open Compare & Research', href: '/compare' },
          ],
        };
      }
    } catch {
      // fall through
    }
  }

  // 8. EMI / Financing Calculation (`calculator` + `get_showroom_info`)
  if (/\b(emi|finance|financing|loan|apr|credit|interest|down payment|calculate|monthly)\b/.test(lower)) {
    const priceMatch = userText.replace(/,/g, '').match(/\$?(\d{4,6})/);
    const kMatch = lower.match(/\$?\s*(\d{2,3})\s*k/);
    const targetPrice = priceMatch
      ? Number(priceMatch[1])
      : kMatch
        ? Number(kMatch[1]) * 1000
        : null;

    if (targetPrice && targetPrice >= 1000) {
      const down = Math.round(targetPrice * 0.2);
      const emi = calculateEmi(targetPrice, down, 6.49, 60);
      return {
        source: 'database',
        toolUsed: 'calculator',
        content: `For ${formatCurrency(targetPrice)} with 20% down (${formatCurrency(down)}) at 6.49% APR over 60 months:\n• Estimated Monthly Payment: ${formatCurrency(emi.monthlyPayment)}/month\n• Total Interest: ${formatCurrency(emi.totalInterest)}\n\n${showroomInfo.financingSummary}`,
        links: [
          { label: 'Open EMI Calculator', href: '/finance' },
          { label: 'Required Documents', href: '/finance#documents' },
        ],
      };
    }

    return {
      source: 'database',
      toolUsed: 'get_showroom_info',
      content: `${showroomInfo.financingSummary}\n\nWant a payment estimate? Ask something like "Calculate EMI for $45000".`,
      links: [
        { label: 'Open EMI Calculator', href: '/finance' },
        { label: 'Required Documents', href: '/finance#documents' },
      ],
    };
  }

  // 9. Test drive booking intent (`book_test_drive`)
  if (/\b(test drive|book|appointment|reserve|schedule drive)\b/.test(lower)) {
    return {
      source: 'database',
      toolUsed: 'book_test_drive',
      content: `You can reserve a private test drive during showroom hours (${showroomInfo.hoursWeekday} · ${showroomInfo.hoursSunday}). Live slots lock immediately in Firestore and include calendar + email confirmation.`,
      links: [
        { label: 'Open Test Drive Booking', href: '/test-drive' },
        { label: 'Check Availability Tool', href: '/services' },
      ],
    };
  }

  // 10. Live inventory filtering by body type, fuel, make, model, status, or price
  const bodyTypes = ['suv', 'sedan', 'hatchback', 'coupe', 'electric', 'pickup'];
  const fuels = ['petrol', 'diesel', 'hybrid', 'electric'];
  const matchedBody = bodyTypes.find((b) => lower.includes(b));
  const matchedFuel = fuels.find((f) => lower.includes(f));
  const underK = lower.match(/under\s*\$?\s*(\d{2,3})\s*k/);
  const underNum = lower.replace(/,/g, '').match(/under\s*\$?\s*(\d{4,6})/);
  const maxPrice = underK
    ? Number(underK[1]) * 1000
    : underNum
      ? Number(underNum[1])
      : null;

  const matchedMakeModel = allCars.filter((car) => {
    const mk = car.make.toLowerCase();
    const md = car.model.toLowerCase();
    return lower.includes(mk) || lower.includes(md) || (md.split(' ')[0].length >= 4 && lower.includes(md.split(' ')[0]));
  });

  if (matchedMakeModel.length > 0 || matchedBody || matchedFuel || maxPrice !== null) {
    let matches = matchedMakeModel.length > 0 ? matchedMakeModel : allCars;
    if (matchedBody) {
      matches = matches.filter((c) => c.bodyType.toLowerCase() === matchedBody);
    }
    if (matchedFuel) {
      matches = matches.filter((c) => c.fuel.toLowerCase() === matchedFuel);
    }
    if (maxPrice !== null) {
      matches = matches.filter((c) => c.price <= maxPrice);
    }
    if (lower.includes('available') && !lower.includes('unavailable')) {
      matches = matches.filter((c) => getEffectiveStatus(c) === 'Available');
    } else if (lower.includes('sold')) {
      matches = matches.filter((c) => getEffectiveStatus(c) === 'Sold');
    } else if (lower.includes('reserved')) {
      matches = matches.filter((c) => getEffectiveStatus(c) === 'Reserved');
    }

    if (matches.length > 0) {
      const top = matches.slice(0, 6);
      const lines = top.map((c) => `• ${formatCarLine(c, getEffectiveStatus(c))}`).join('\n');
      const filterParams = new URLSearchParams();
      if (matchedBody) filterParams.set('bodyType', matchedBody[0].toUpperCase() + matchedBody.slice(1));
      if (matchedFuel) filterParams.set('fuel', matchedFuel[0].toUpperCase() + matchedFuel.slice(1));
      if (maxPrice !== null) filterParams.set('maxPrice', String(maxPrice));
      const filterHref = filterParams.toString() ? `/cars?${filterParams.toString()}` : '/cars';

      return {
        source: 'database',
        toolUsed: 'search_inventory',
        content: `Found ${matches.length} matching vehicle${matches.length === 1 ? '' : 's'} in live inventory:\n${lines}${matches.length > 6 ? `\n…and ${matches.length - 6} more.` : ''}`,
        links: [
          ...top.slice(0, 3).map((c) => ({ label: `${c.make} ${c.model}`, href: `/cars/${c.id}` })),
          { label: 'View Filtered Inventory', href: filterHref },
        ],
      };
    }

    return {
      source: 'database',
      toolUsed: 'search_inventory',
      content: `No vehicles matched that exact filter across our ${allCars.length} live cars. Try raising your budget or browsing the full inventory.`,
      links: [{ label: 'Browse All Cars', href: '/cars' }],
    };
  }

  // 11. Summary questions: "how many cars", "inventory", "list all", "what cars"
  if (/\b(how many|inventory|stock|all cars|list cars|what cars|showroom cars|everything|summary|overview)\b/.test(lower)) {
    const availCount = allCars.filter((c) => getEffectiveStatus(c) === 'Available').length;
    const makes = Array.from(new Set(allCars.map((c) => c.make))).join(', ');
    const minPrice = Math.min(...allCars.map((c) => c.price));
    const maxP = Math.max(...allCars.map((c) => c.price));
    return {
      source: 'database',
      toolUsed: 'search_inventory + get_showroom_info',
      content: `${showroomInfo.name} Live Overview:\n• Vehicles: ${allCars.length} total (${availCount} available now)\n• Price Range: ${formatCurrency(minPrice)} – ${formatCurrency(maxP)}\n• Brands: ${makes}\n• Hours: ${showroomInfo.hoursWeekday} · ${showroomInfo.hoursSunday}\n• Address: ${showroomInfo.address}\n• Phone: ${showroomInfo.phone}`,
      links: [
        { label: `Browse ${allCars.length} Cars`, href: '/cars' },
        { label: 'MCP Services', href: '/services' },
        { label: 'Book a Test Drive', href: '/test-drive' },
      ],
    };
  }

  // 12. FAQ keyword search
  const allFaqs = [...HOME_FAQS, ...FINANCE_FAQS];
  const tokens = lower.split(/\s+/).filter((t) => t.length >= 4);
  const faqMatch = allFaqs.find((faq) => {
    const q = `${faq.question} ${faq.answer}`.toLowerCase();
    return tokens.some((tok) => q.includes(tok));
  });
  if (faqMatch) {
    return {
      source: 'database',
      toolUsed: 'get_showroom_info',
      content: `${faqMatch.question}\n${faqMatch.answer}`,
      links: [
        { label: 'All FAQs', href: '/contact#faq' },
        { label: 'Browse Inventory', href: '/cars' },
      ],
    };
  }

  // Default helpful grounded response
  const availCount = allCars.filter((c) => getEffectiveStatus(c) === 'Available').length;
  return {
    source: 'database',
    toolUsed: 'get_showroom_info',
    content: `I'm connected to ${showroomInfo.name}'s live database (${allCars.length} vehicles, ${availCount} available). Ask me about:\n• Showroom timings, address, phone, or policies\n• Specific cars (e.g. "AV-011" or "SUVs under $35k" or "Ford Pickup")\n• Open test drive slots tomorrow\n• Financing terms, required documents, or EMI math`,
    links: [
      { label: 'Browse Inventory', href: '/cars' },
      { label: 'Open MCP Services', href: '/services' },
      { label: 'Book Test Drive', href: '/test-drive' },
    ],
  };
}
