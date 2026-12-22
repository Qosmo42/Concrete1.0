<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class MessageDeliveryController extends Controller
{
    public function index(Request $request)
    {
        $data = $request->validate(['status' => ['sometimes', 'in:pending,blocked_provider,failed,sent,expired,cancelled']]);

        return response()->json(DB::table('outbound_messages')->when($request->user()->role === 'member',
            fn ($q) => $q->where('user_id', $request->user()->id))
            ->when(isset($data['status']), fn ($q) => $q->where('status', $data['status']))->orderByDesc('id')
            ->simplePaginate(25, ['public_id as id', 'channel', 'event_type', 'status', 'attempts', 'scheduled_at', 'sent_at', 'expires_at']));
    }
}
