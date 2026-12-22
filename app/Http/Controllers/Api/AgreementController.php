<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ProgramMember;
use App\Support\AuditLog;
use App\Support\PrivateMedia;
use App\Support\SelfRegistration;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

class AgreementController extends Controller
{
    public function store(Request $request, string $programMember)
    {
        $data = $request->validate(['document' => ['required', 'file', 'mimetypes:application/pdf', 'max:5120'],
            'document_version' => ['required', 'string', 'max:64'], 'reason' => ['required', 'string', 'max:1000']]);
        $key = Storage::disk('local')->putFile('agreements', $data['document']);
        abort_unless($key, 503);
        try {
            $record = DB::transaction(function () use ($request, $programMember, $data, $key) {
                $member = ProgramMember::query()->forKol()->where('public_id', $programMember)->lockForUpdate()->firstOrFail();
                abort_if($member->status === 'deleted', 409);
                abort_if(DB::table('agreements')->where('program_member_id', $member->id)->where('document_version', $data['document_version'])->exists(), 409);
                DB::table('agreements')->where('program_member_id', $member->id)->where('status', 'pending')->update(['status' => 'superseded', 'updated_at' => now()]);
                $id = DB::table('agreements')->insertGetId(['program_member_id' => $member->id, 'private_file_key' => $key,
                    'document_version' => $data['document_version'], 'status' => 'pending',
                    'sha256' => hash_file('sha256', $data['document']->getRealPath()), 'created_at' => now(), 'updated_at' => now()]);
                AuditLog::record($request->user()->id, 'agreement.uploaded', 'agreement', $id, $data['reason'], [], ['version' => $data['document_version']]);

                return DB::table('agreements')->find($id);
            }, 3);
        } catch (\Throwable $e) {
            Storage::disk('local')->delete($key);
            throw $e;
        }

        return response()->json(['data' => ['id' => $record->public_id, 'document_version' => $record->document_version, 'status' => $record->status]], 201);
    }

    public function download(Request $request, string $membership, string $agreement)
    {
        $member = $request->user()->accessibleMembership($membership);
        $record = DB::table('agreements')->where('program_member_id', $member->id)->where('public_id', $agreement)->first();
        abort_unless($record, 404);

        return PrivateMedia::download($record->private_file_key);
    }

    public function accept(Request $request, string $membership, string $agreement)
    {
        $request->validate(['accepted' => ['required', 'accepted'], 'document_version' => ['required', 'string', 'max:64']]);
        $member = $request->user()->accessibleMembership($membership);
        DB::transaction(function () use ($request, $member, $agreement): void {
            ProgramMember::query()->whereKey($member->id)->lockForUpdate()->firstOrFail();
            $record = DB::table('agreements')->where('program_member_id', $member->id)->where('public_id', $agreement)->lockForUpdate()->first();
            abort_unless($record, 404);
            abort_unless($record->document_version === $request->input('document_version') && in_array($record->status, ['pending', 'accepted'], true), 409);
            if ($record->accepted_at === null) {
                DB::table('agreements')->where('id', $record->id)->update(['status' => 'accepted', 'accepted_at' => now(), 'updated_at' => now()]);
                AuditLog::record($request->user()->id, 'agreement.accepted', 'agreement', $record->id, 'Member accepted agreement.', [], ['version' => $record->document_version]);
            }
            SelfRegistration::complete($member);
        }, 3);

        return response()->noContent();
    }
}
