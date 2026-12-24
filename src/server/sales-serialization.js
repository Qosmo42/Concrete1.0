export function serializeSale(sale) {
  return {
    id: sale.id,
    invoiceNumber: sale.invoiceNumber,
    currency: sale.currency,
    subtotalMinor: sale.subtotalMinor,
    discountType: sale.discountType,
    discountValue: sale.discountValue,
    discountMinor: sale.discountMinor,
    totalMinor: sale.totalMinor,
    paymentMethod: sale.paymentMethod,
    paidAmountMinor: sale.paidAmountMinor,
    changeAmountMinor: sale.changeAmountMinor,
    createdAt: sale.createdAt,
    items: sale.items.map((item) => ({
      id: item.id,
      productId: item.productId,
      productNameSnapshot: item.productNameSnapshot,
      productNameArSnapshot: item.productNameArSnapshot,
      skuSnapshot: item.skuSnapshot,
      quantity: item.quantity,
      unitPriceMinor: item.unitPriceMinor,
      lineTotalMinor: item.lineTotalMinor,
    })),
  };
}

export function serializeSaleSummary(sale) {
  return {
    id: sale.id,
    invoiceNumber: sale.invoiceNumber,
    createdAt: sale.createdAt,
    subtotalMinor: sale.subtotalMinor,
    discountMinor: sale.discountMinor,
    totalMinor: sale.totalMinor,
    paymentMethod: sale.paymentMethod,
    itemCount: sale.items.reduce((total, item) => total + item.quantity, 0),
  };
}
