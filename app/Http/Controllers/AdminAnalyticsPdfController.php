<?php

namespace App\Http\Controllers;

use App\Filament\Pages\DistributorAnalytics;
use App\Filament\Pages\ShopAnalytics;
use Barryvdh\DomPDF\Facade\Pdf;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

class AdminAnalyticsPdfController extends Controller
{
    public function distributorPdf(Request $request): Response
    {
        abort_unless($request->user()?->isSuperAdmin(), 403);

        $distributorId = (string) $request->query('distributor_id', 'all');
        $period = (string) $request->query('period', 'all');
        $dateFrom = $request->query('from');
        $dateTo = $request->query('to');
        $mode = (string) $request->query('mode', 'stream');

        $data = DistributorAnalytics::buildAnalyticsData($distributorId, $period, $dateFrom, $dateTo);

        $pdf = Pdf::loadView('admin.pdf.distributor-analytics-pdf', [
            'data' => $data,
            'bee2bixLogoDataUri' => $this->bee2bixLogoDataUri(),
        ])->setPaper('a4', 'portrait');

        $slug = $data['selected_distributor']
            ? preg_replace('/[^A-Za-z0-9_-]+/', '-', (string) $data['selected_distributor']->business_name)
            : 'all-distributors';
        $filename = "bee2bix-distributor-analytics-{$slug}-" . now()->format('Y-m-d') . '.pdf';

        return $mode === 'download' ? $pdf->download($filename) : $pdf->stream($filename);
    }

    public function shopPdf(Request $request): Response
    {
        abort_unless($request->user()?->isSuperAdmin(), 403);

        $shopUserId = (string) $request->query('shop_user_id', 'all');
        $period = (string) $request->query('period', 'all');
        $dateFrom = $request->query('from');
        $dateTo = $request->query('to');
        $mode = (string) $request->query('mode', 'stream');

        $data = ShopAnalytics::buildAnalyticsData($shopUserId, $period, $dateFrom, $dateTo);

        $pdf = Pdf::loadView('admin.pdf.shop-analytics-pdf', [
            'data' => $data,
            'bee2bixLogoDataUri' => $this->bee2bixLogoDataUri(),
        ])->setPaper('a4', 'portrait');

        $shopLabel = $data['primary_shop']?->shop_name ?? $data['selected_owner']?->name ?? 'all-shops';
        $slug = preg_replace('/[^A-Za-z0-9_-]+/', '-', (string) $shopLabel);
        $filename = "bee2bix-shop-analytics-{$slug}-" . now()->format('Y-m-d') . '.pdf';

        return $mode === 'download' ? $pdf->download($filename) : $pdf->stream($filename);
    }

    private function bee2bixLogoDataUri(): ?string
    {
        $jpgPath = public_path('images/bee2bix-logo-pdf.jpg');
        if (is_file($jpgPath) && is_readable($jpgPath)) {
            $raw = file_get_contents($jpgPath);
            if ($raw !== false) {
                return 'data:image/jpeg;base64,' . base64_encode($raw);
            }
        }

        $pngPath = public_path('images/bee2bix-logo.png');
        if (extension_loaded('gd') && is_file($pngPath) && is_readable($pngPath)) {
            $raw = file_get_contents($pngPath);
            if ($raw !== false) {
                return 'data:image/png;base64,' . base64_encode($raw);
            }
        }

        return null;
    }
}
