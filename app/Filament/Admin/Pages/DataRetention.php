<?php

namespace App\Filament\Admin\Pages;

use App\Actions\Retention\ExecuteRetention;
use App\Actions\Retention\ManageRetention;
use App\Models\Event;
use App\Models\User;
use Filament\Actions\Action;
use Filament\Forms\Components\Checkbox;
use Filament\Forms\Components\DateTimePicker;
use Filament\Forms\Components\Select;
use Filament\Forms\Components\Textarea;
use Filament\Forms\Components\TextInput;
use Filament\Notifications\Notification;
use Filament\Pages\Page;
use Filament\Support\Icons\Heroicon;
use Illuminate\Support\Facades\DB;
use UnitEnum;

class DataRetention extends Page
{
    protected static ?string $slug = 'data-retention';

    protected static ?string $title = 'Retensi Data';

    protected static ?string $navigationLabel = 'Retensi Data';

    protected static string|UnitEnum|null $navigationGroup = 'SISTEM';

    protected static ?int $navigationSort = 2;

    protected static string|\BackedEnum|null $navigationIcon = Heroicon::OutlinedArchiveBox;

    protected string $view = 'filament.admin.pages.data-retention';

    public static function canAccess(): bool
    {
        return auth()->user()?->canAccessAdministration() === true;
    }

    /** @return array<int, object> */
    public function rows(): array
    {
        return DB::table('events')->leftJoin('retention_cases', 'retention_cases.event_id', '=', 'events.id')
            ->select('events.id', 'events.name', 'events.officially_closed_at', 'retention_cases.status',
                'retention_cases.preview', 'retention_cases.report', 'retention_cases.failure', 'retention_cases.approved_at')
            ->whereNotNull('events.officially_closed_at')->orderByDesc('events.year')->get()->all();
    }

    /** @return array<int, object> */
    public function requests(): array
    {
        return DB::table('retention_requests')->join('events', 'events.id', '=', 'retention_requests.event_id')
            ->select('retention_requests.id', 'events.name as event_name', 'retention_requests.decision',
                'retention_requests.received_at', 'retention_requests.processed_at', 'retention_requests.response_reference')
            ->orderByDesc('retention_requests.id')->limit(50)->get()->all();
    }

    /** @return array<int, object> */
    public function holds(): array
    {
        return DB::table('retention_holds')->join('events', 'events.id', '=', 'retention_holds.event_id')
            ->select('retention_holds.id', 'events.name as event_name', 'retention_holds.registration_id',
                'retention_holds.custodian', 'retention_holds.review_at')
            ->whereNull('retention_holds.released_at')->orderBy('retention_holds.review_at')->get()->all();
    }

    /** @return array<Action> */
    protected function getHeaderActions(): array
    {
        return [
            Action::make('close')->label('Catat penutupan resmi')->schema([
                $this->eventSelect(), DateTimePicker::make('closed_at')->label('Waktu penutupan resmi')->required(),
                TextInput::make('authority_name')->label('Ketua panitia yang menetapkan')->required(),
                Textarea::make('reference')->label('Rujukan konfirmasi penutupan')->required(),
            ])->requiresConfirmation()->action(function (array $data): void {
                app(ManageRetention::class)->close($this->admin(), $this->event($data), $data['closed_at'], $data['authority_name'], $data['reference']);
                $this->success('Penutupan resmi dicatat.');
            }),
            Action::make('preview')->label('Buat pratinjau')->schema([$this->eventSelect()])
                ->action(function (array $data): void {
                    app(ManageRetention::class)->preview($this->admin(), $this->event($data));
                    $this->success('Pratinjau jumlah data dibuat.');
                }),
            Action::make('hold')->label('Buat legal hold')->schema([
                $this->eventSelect(), TextInput::make('registration_id')->label('ID pendaftaran')->integer()->required(),
                Textarea::make('reason')->label('Alasan')->required(),
                Textarea::make('legal_basis')->label('Dasar pemrosesan')->required(),
                TextInput::make('custodian')->label('Penanggung jawab')->required(),
                DateTimePicker::make('review_at')->label('Tanggal evaluasi')->required(),
            ])->requiresConfirmation()->action(function (array $data): void {
                $event = $this->event($data);
                app(ManageRetention::class)->hold($this->admin(), $event, $data);
                $this->success('Legal hold dicatat. Pratinjau perlu diperbarui.');
            }),
            Action::make('releaseHold')->label('Lepaskan legal hold')->schema([
                $this->eventSelect(), TextInput::make('hold_id')->label('ID legal hold')->integer()->required(),
            ])->requiresConfirmation()->action(function (array $data): void {
                app(ManageRetention::class)->releaseHold($this->admin(), $this->event($data), (int) $data['hold_id']);
                $this->success('Legal hold dilepas. Pratinjau perlu diperbarui.');
            }),
            Action::make('approve')->label('Setujui pelaksanaan')->schema([
                $this->eventSelect(), Textarea::make('authorization_reference')->label('Rujukan otorisasi dan pemeriksaan kebutuhan lanjutan')->required(),
            ])
                ->requiresConfirmation()->action(function (array $data): void {
                    app(ManageRetention::class)->approve($this->admin(), $this->event($data), $data['authorization_reference']);
                    $this->success('Pelaksanaan disetujui. Eksekusi operasional tetap memerlukan pengaktifan terpisah.');
                }),
            Action::make('recordRequest')->label('Catat permintaan penghapusan')->schema([
                $this->eventSelect(), TextInput::make('registration_id')->label('ID pendaftaran')->integer()->required(),
                Select::make('requester_authority')->label('Kewenangan pemohon')->options([
                    'participant' => 'Peserta', 'guardian' => 'Wali', 'authorized_representative' => 'Perwakilan berwenang',
                ])->required(),
                TextInput::make('channel_reference')->label('Rujukan kanal resmi, tanpa data pribadi')->required(),
                DateTimePicker::make('received_at')->label('Waktu penerimaan')->required(),
            ])->action(function (array $data): void {
                app(ManageRetention::class)->recordRequest($this->admin(), $this->event($data), $data);
                $this->success('Permintaan dicatat. Verifikasi identitas dan kewenangan diperlukan.');
            }),
            Action::make('assessRequest')->label('Nilai permintaan')->schema([
                $this->eventSelect(), TextInput::make('request_id')->label('ID permintaan')->integer()->required(),
                Checkbox::make('identity_verified')->label('Identitas dan kewenangan telah diverifikasi'),
                Select::make('decision')->label('Keputusan')->options([
                    'approved' => 'Disetujui', 'restricted' => 'Ditunda dengan dasar sah', 'rejected' => 'Ditolak',
                ])->required(),
                Textarea::make('decision_reason')->label('Dasar keputusan, tanpa data pribadi berlebih')->required(),
            ])->requiresConfirmation()->action(function (array $data): void {
                app(ManageRetention::class)->assessRequest($this->admin(), $this->event($data), (int) $data['request_id'], $data);
                $this->success('Penilaian permintaan dicatat.');
            }),
            Action::make('executeRequest')->label('Laksanakan permintaan disetujui')->schema([
                $this->eventSelect(), TextInput::make('request_id')->label('ID permintaan')->integer()->required(),
            ])->visible(fn (): bool => config('collectiva.retention.execution_enabled', false) === true)
                ->requiresConfirmation()->action(function (array $data): void {
                    app(ExecuteRetention::class)->handleRequest($this->admin(), $this->event($data), (int) $data['request_id']);
                    $this->success('Hasil penghapusan dicatat. Verifikasi dan tanggapan kepada pemohon diperlukan.');
                }),
            Action::make('recordResponse')->label('Catat tanggapan pemohon')->schema([
                $this->eventSelect(), TextInput::make('request_id')->label('ID permintaan')->integer()->required(),
                TextInput::make('response_reference')->label('Rujukan tanggapan, tanpa data pribadi')->required(),
            ])->action(function (array $data): void {
                app(ManageRetention::class)->recordResponse($this->admin(), $this->event($data), (int) $data['request_id'], $data['response_reference']);
                $this->success('Rujukan tanggapan dicatat.');
            }),
        ];
    }

    private function eventSelect(): Select
    {
        return Select::make('event_id')->label('Edisi acara')->options(fn (): array => Event::query()->orderByDesc('year')->pluck('name', 'id')->all())
            ->required()->searchable();
    }

    /** @param array<string, mixed> $data */
    private function event(array $data): Event
    {
        return Event::query()->whereKey($data['event_id'])->firstOrFail();
    }

    private function admin(): User
    {
        $user = auth()->user();
        abort_unless($user instanceof User && $user->canAccessAdministration(), 403);

        return $user;
    }

    private function success(string $message): void
    {
        Notification::make()->title($message)->success()->send();
    }
}
