<?php

namespace App\Http\Controllers;

use App\Support\ApiDocumentationSpec;
use Illuminate\Http\Request;
use Illuminate\View\View;

class AdminApiDocsController extends Controller
{
    public function show(Request $request): View
    {
        $user = $request->user();
        abort_unless($user && $user->isSuperAdmin(), 403, 'Only Super Admins can view the API Documentation.');

        $groups = ApiDocumentationSpec::groups();
        $totalEndpoints = collect($groups)
            ->flatMap(fn (array $g) => $g['sections'])
            ->sum(fn (array $s) => count($s['endpoints']));

        return view('admin.api-docs', [
            'groups' => $groups,
            'totalEndpoints' => $totalEndpoints,
            'baseUrl' => rtrim(url('/api/v1'), '/'),
            'rootUrl' => rtrim(url('/'), '/'),
            'user' => $user,
        ]);
    }
}
