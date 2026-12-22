<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Support\PrivateMedia;
use App\Support\TrackerAccess;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\StreamedResponse;
use Throwable;

class TrackerController extends Controller
{
    public function weights(Request $request, string $membership): JsonResponse
    {
        $member = $request->user()->accessibleMembership($membership);

        return response()->json(DB::table('weight_entries')->where('program_member_id', $member->id)
            ->orderByDesc('measured_on')->orderByDesc('weight_entries.id')->simplePaginate(25, ['public_id as id', 'measured_on', 'weight_kg'])
            ->through(function (object $entry): object {
                $entry->weight_kg = (float) $entry->weight_kg;

                return $entry;
            }),
            200, ['Cache-Control' => 'no-store']);
    }

    public function storeWeight(Request $request, string $membership): JsonResponse
    {
        $member = $request->user()->accessibleMembership($membership);
        $data = $request->validate([
            'measured_on' => ['required', 'date_format:Y-m-d'],
            'weight_kg' => ['required', 'numeric', 'decimal:0,2', 'min:0.01', 'max:9999.99'],
        ]);
        $id = (string) Str::uuid();
        TrackerAccess::write($member, $request->user(), function () use ($member, $data, $id): void {
            if (DB::table('weight_entries')->where('program_member_id', $member->id)->where('measured_on', $data['measured_on'])->exists()) {
                throw ValidationException::withMessages(['measured_on' => 'Weight has already been recorded for this date.']);
            }
            DB::table('weight_entries')->insert($data + [
                'public_id' => $id,
                'program_member_id' => $member->id,
                'created_at' => now(),
            ]);
        }, ['measured_on' => $data['measured_on']]);

        return response()->json(['data' => ['id' => $id] + $data], 201, ['Cache-Control' => 'no-store']);
    }

    public function activities(Request $request, string $membership): JsonResponse
    {
        $member = $request->user()->accessibleMembership($membership);

        return response()->json(DB::table('activity_logs')->where('program_member_id', $member->id)
            ->orderByDesc('activity_date')->orderByDesc('activity_logs.id')
            ->simplePaginate(25, ['public_id as id', 'activity_type', 'activity_date', 'duration_minutes', 'notes']),
            200, ['Cache-Control' => 'no-store']);
    }

    public function storeActivity(Request $request, string $membership): JsonResponse
    {
        $member = $request->user()->accessibleMembership($membership);
        $data = $request->validate([
            'activity_type' => ['required', 'in:walking,gym,cycling,other'],
            'activity_date' => ['required', 'date_format:Y-m-d'],
            'duration_minutes' => ['nullable', 'integer', 'between:1,65535'],
            'notes' => ['nullable', 'string', 'max:65535'],
        ]);
        $id = (string) Str::uuid();
        TrackerAccess::write($member, $request->user(), fn () => DB::table('activity_logs')->insert($data + [
            'public_id' => $id,
            'program_member_id' => $member->id,
            'created_at' => now(),
            'updated_at' => now(),
        ]));

        return response()->json(['data' => ['id' => $id] + $data], 201, ['Cache-Control' => 'no-store']);
    }

    public function photos(Request $request, string $membership): JsonResponse
    {
        $member = $request->user()->accessibleMembership($membership);
        $photos = DB::table('progress_photos')->where('program_member_id', $member->id)
            ->orderByDesc('captured_on')->orderByDesc('progress_photos.id')
            ->simplePaginate(25, ['public_id as id', 'captured_on', 'angle'])
            ->through(fn (object $photo) => (array) $photo + [
                'download_url' => URL::temporarySignedRoute('member.progress-photos.download', now()->addMinutes(5), [
                    'membership' => $member->public_id,
                    'photo' => $photo->id,
                ]),
            ]);

        return response()->json($photos, 200, ['Cache-Control' => 'no-store']);
    }

    public function storePhoto(Request $request, string $membership): JsonResponse
    {
        $member = $request->user()->accessibleMembership($membership);
        $data = $request->validate([
            'captured_on' => ['required', 'date_format:Y-m-d'],
            'angle' => ['required', 'in:front,side'],
            'photo' => ['required', ...PrivateMedia::validationRules('progress')],
        ]);

        $disk = Storage::disk('local');
        $key = PrivateMedia::storeProgressPhoto($data['photo'], 'photo')['private_file_key'];

        $id = (string) Str::uuid();

        try {
            TrackerAccess::write($member, $request->user(), fn () => DB::table('progress_photos')->insert([
                'public_id' => $id,
                'program_member_id' => $member->id,
                'private_file_key' => $key,
                'captured_on' => $data['captured_on'],
                'angle' => $data['angle'],
                'uploaded_at' => now(),
            ]), ['captured_on' => $data['captured_on']]);
        } catch (Throwable $exception) {
            $disk->delete($key);

            throw $exception;
        }

        return response()->json(['data' => [
            'id' => $id,
            'captured_on' => $data['captured_on'],
            'angle' => $data['angle'],
        ]], 201, ['Cache-Control' => 'no-store']);
    }

    public function download(Request $request, string $membership, string $photo): StreamedResponse
    {
        $member = $request->user()->accessibleMembership($membership);
        $key = DB::table('progress_photos')->where('program_member_id', $member->id)->where('public_id', $photo)
            ->value('private_file_key');
        abort_if($key === null, 404);

        return PrivateMedia::download($key);
    }
}
