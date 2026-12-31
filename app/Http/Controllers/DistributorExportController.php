<?php

namespace App\Http\Controllers;

use App\Filament\Distributor\Pages\Reports as DistributorReportsPage;
use App\Filament\Distributor\Resources\OrderResource;
use App\Models\Grn;
use App\Models\Order;
use App\Models\Product;
use App\Models\Shop;
use App\Models\ShopPayment;
use App\Models\SupplierPayment;
use App\Support\DistributorContext;
use Barryvdh\DomPDF\Facade\Pdf;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Storage;
use Illuminate\View\View;
use Symfony\Component\HttpFoundation\StreamedResponse;

class DistributorExportController extends Controller
{
    public function invoice(Request $request, Order $order): View
    {
        $distributor = DistributorContext::current();

        abort_unless($distributor && $order->distributor_id === $distributor->id, 403);

        if (DistributorContext::isSalesRep()) {
            $repId = DistributorContext::currentSalesRep()?->id;
            abort_unless($repId && $order->sales_rep_id === $repId, 403);
        }

        $order->load(['shop', 'salesRep', 'items.product.measurement', 'distributor']);

        return view('distributor.invoice', [
            'order' => $order,
            'distributor' => $distributor,
        ]);
    }

    public function shopPaymentInvoice(Request $request, ShopPayment $shopPayment): View
    {
        $distributor = DistributorContext::current();

        abort_unless($distributor && $shopPayment->distributor_id === $distributor->id, 403);

        $shopPayment->load(['shop', 'order', 'approver']);

        return view('distributor.shop-payment-invoice', [
            'payment' => $shopPayment,
            'distributor' => $distributor,
            'autoPrint' => $request->boolean('print'),
        ]);
    }

    public function supplierPaymentInvoice(Request $request, SupplierPayment $supplierPayment): View
    {
        abort_unless(DistributorContext::isDistributorOwner(), 403);

        $distributor = DistributorContext::current();

        abort_unless($distributor && $supplierPayment->distributor_id === $distributor->id, 403);

        $supplierPayment->load(['supplier', 'grn', 'recorder']);

        return view('distributor.supplier-payment-invoice', [
            'payment' => $supplierPayment,
            'distributor' => $distributor,
            'autoPrint' => $request->boolean('print'),
        ]);
    }

    public function pendingOrdersPulse(Request $request): JsonResponse
    {
        abort_unless(DistributorContext::isDistributorOwner(), 403);

        $distributorId = (int) DistributorContext::id();

        $pendingQuery = Order::where('distributor_id', $distributorId)
            ->where('status', Order::STATUS_PENDING);

        $latest = (clone $pendingQuery)->with('shop')->latest('id')->first();

        return response()->json([
            'ok' => true,
            'pending_count' => (clone $pendingQuery)->count(),
            'latest_order' => $latest ? [
                'id' => $latest->id,
                'order_number' => $latest->order_number,
                'shop_name' => $latest->shop?->shop_name ?? 'Retail Shop',
                'total_amount' => (float) $latest->total_amount,
                'payment_method' => $latest->payment_method,
                'url' => OrderResource::getUrl('view', ['record' => $latest]),
            ] : null,
        ]);
    }

    public function reportPdf(Request $request): Response
    {
        abort_unless(DistributorContext::isDistributorOwner(), 403);

        $distributor = DistributorContext::current();
        abort_unless($distributor !== null, 403);

        $period = (string) $request->query('period', 'month');
        $from = $request->query('from');
        $to = $request->query('to');

        $report = DistributorReportsPage::buildReportPayload($distributor->id, $period, $from, $to);

        $distributorLogoDataUri = \App\Support\MediaStorage::pdfSafeDataUri($distributor->business_logo);

        $bee2bixLogoPdfPath = public_path('images/bee2bix-logo-pdf.jpg');
        $bee2bixLogoPngPath = public_path('images/bee2bix-logo.png');
        $bee2bixLogoDataUri = is_file($bee2bixLogoPdfPath)
            ? $this->fileToPdfSafeDataUri($bee2bixLogoPdfPath)
            : (is_file($bee2bixLogoPngPath) ? $this->fileToPdfSafeDataUri($bee2bixLogoPngPath) : null);

        $pdf = Pdf::loadView('distributor.report-pdf', [
            'distributor' => $distributor,
            'report' => $report,
            'distributorLogoDataUri' => $distributorLogoDataUri,
            'bee2bixLogoDataUri' => $bee2bixLogoDataUri,
        ])->setPaper('a4', 'portrait');

        $filename = 'bee2bix-report-' . $period . '-' . now()->format('Y-m-d') . '.pdf';

        return $pdf->download($filename);
    }

    public function grnPdf(Request $request, Grn $grn, string $mode = 'stream'): Response
    {
        abort_unless(DistributorContext::isDistributorOwner(), 403);

        $distributor = DistributorContext::current();

        abort_unless($distributor && $grn->distributor_id === $distributor->id, 403);

        $grn->load(['supplier', 'items', 'creator']);

        $distributorLogoDataUri = \App\Support\MediaStorage::pdfSafeDataUri($distributor->business_logo);

        $bee2bixLogoPdfPath = public_path('images/bee2bix-logo-pdf.jpg');
        $bee2bixLogoPngPath = public_path('images/bee2bix-logo.png');
        $bee2bixLogoDataUri = is_file($bee2bixLogoPdfPath)
            ? $this->fileToPdfSafeDataUri($bee2bixLogoPdfPath)
            : (is_file($bee2bixLogoPngPath) ? $this->fileToPdfSafeDataUri($bee2bixLogoPngPath) : null);

        $pdf = Pdf::loadView('distributor.grn-pdf', [
            'grn' => $grn,
            'distributor' => $distributor,
            'distributorLogoDataUri' => $distributorLogoDataUri,
            'bee2bixLogoDataUri' => $bee2bixLogoDataUri,
        ])->setPaper('a4', 'portrait');

        $filename = preg_replace('/[^A-Za-z0-9_-]+/', '-', (string) $grn->grn_invoice_no) . '.pdf';

        if ($mode === 'download') {
            return $pdf->download($filename);
        }

        return $pdf->stream($filename);
    }

    private function fileToPdfSafeDataUri(string $absolutePath): ?string
    {
        if (! is_file($absolutePath) || ! is_readable($absolutePath)) {
            return null;
        }

        $mime = mime_content_type($absolutePath) ?: 'image/png';

        // DomPDF embeds JPEG and SVG without GD; PNG/WEBP require GD unless converted to JPEG first.
        if (in_array($mime, ['image/jpeg', 'image/jpg', 'image/svg+xml'], true) || extension_loaded('gd')) {
            $contents = file_get_contents($absolutePath);

            return $contents !== false ? 'data:' . $mime . ';base64,' . base64_encode($contents) : null;
        }

        if (PHP_OS_FAMILY === 'Windows') {
            $cacheDir = storage_path('app/pdf-logo-cache');
            if (! is_dir($cacheDir)) {
                @mkdir($cacheDir, 0755, true);
            }

            $cachedJpg = $cacheDir . DIRECTORY_SEPARATOR . md5($absolutePath . '|' . filemtime($absolutePath)) . '.jpg';

            if (! is_file($cachedJpg)) {
                $srcEsc = str_replace("'", "''", $absolutePath);
                $dstEsc = str_replace("'", "''", $cachedJpg);
                $ps = "Add-Type -AssemblyName System.Drawing; "
                    . "\$s=[System.Drawing.Image]::FromFile('{$srcEsc}'); "
                    . "\$b=New-Object System.Drawing.Bitmap(\$s.Width,\$s.Height); "
                    . "\$g=[System.Drawing.Graphics]::FromImage(\$b); "
                    . "\$g.Clear([System.Drawing.Color]::White); "
                    . "\$g.DrawImage(\$s,0,0,\$s.Width,\$s.Height); "
                    . "\$b.Save('{$dstEsc}',[System.Drawing.Imaging.ImageFormat]::Jpeg); "
                    . "\$g.Dispose(); \$b.Dispose(); \$s.Dispose();";
                @exec('powershell -NoProfile -NonInteractive -Command ' . escapeshellarg($ps));
            }

            if (is_file($cachedJpg) && is_readable($cachedJpg)) {
                $contents = file_get_contents($cachedJpg);

                return $contents !== false ? 'data:image/jpeg;base64,' . base64_encode($contents) : null;
            }
        }

        return null;
    }

    public function exportReport(Request $request, string $type): StreamedResponse
    {
        abort_unless(DistributorContext::isDistributorOwner(), 403);

        $distributor = DistributorContext::current();
        abort_unless($distributor !== null, 403);

        $period = (string) $request->query('period', 'all');
        $from = $request->query('from');
        $to = $request->query('to');
        [$start, $end] = DistributorReportsPage::resolveDateRange($period, $from, $to);

        $filename = "bee2bix-{$type}-" . now()->format('Y-m-d') . '.csv';

        return response()->streamDownload(function () use ($type, $distributor, $start, $end): void {
            $handle = fopen('php://output', 'w');

            if ($type === 'outstanding-credit') {
                fputcsv($handle, ['Shop Name', 'Owner Name', 'Contact No', 'Location', 'Credit Limit (LKR)', 'Outstanding Credit (LKR)', 'Available Credit (LKR)', 'Status']);
                Shop::where('distributor_id', $distributor->id)
                    ->orderByDesc('credit_balance')
                    ->get()
                    ->each(function (Shop $shop) use ($handle): void {
                        fputcsv($handle, [
                            $shop->shop_name,
                            $shop->owner_name,
                            $shop->contact_no,
                            $shop->location,
                            $shop->credit_limit,
                            $shop->credit_balance,
                            $shop->available_credit,
                            ucfirst($shop->status),
                        ]);
                    });
            } elseif ($type === 'stock') {
                fputcsv($handle, ['Product Name', 'Product Code', 'Barcode', 'Category', 'Size / Dim', 'Stock Qty', 'Reorder Level', 'Wholesale Price (LKR)']);
                Product::where('distributor_id', $distributor->id)
                    ->with(['category', 'measurement'])
                    ->orderBy('name')
                    ->get()
                    ->each(function (Product $p) use ($handle): void {
                        fputcsv($handle, [
                            $p->name,
                            $p->product_code,
                            $p->barcode,
                            $p->category?->name,
                            $p->size_with_dimension,
                            $p->stock_quantity,
                            $p->reorder_level,
                            $p->wholesale_price,
                        ]);
                    });
            } else {
                fputcsv($handle, ['Order No', 'Invoice No', 'Shop', 'Payment Method', 'Payment Status', 'Order Status', 'Total (LKR)', 'Date']);
                Order::where('distributor_id', $distributor->id)
                    ->with('shop')
                    ->when($start && $end, fn ($q) => $q->whereBetween('created_at', [$start, $end]))
                    ->latest()
                    ->get()
                    ->each(function (Order $order) use ($handle): void {
                        fputcsv($handle, [
                            $order->order_number,
                            $order->invoice_number,
                            $order->shop?->shop_name,
                            strtoupper($order->payment_method),
                            ucfirst($order->payment_status),
                            ucfirst(str_replace('_', ' ', $order->status)),
                            $order->total_amount,
                            $order->created_at?->format('Y-m-d H:i'),
                        ]);
                    });
            }

            fclose($handle);
        }, $filename, [
            'Content-Type' => 'text/csv; charset=UTF-8',
        ]);
    }
}
