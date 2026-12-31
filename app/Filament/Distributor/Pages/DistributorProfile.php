<?php

namespace App\Filament\Distributor\Pages;

use App\Models\User;
use App\Support\Bee2BixConstants;
use App\Support\DistributorContext;
use Filament\Auth\Pages\EditProfile;
use Filament\Forms\Components\FileUpload;
use Filament\Forms\Components\Select;
use Filament\Forms\Components\Textarea;
use Filament\Forms\Components\TextInput;
use Filament\Schemas\Components\Section;
use Filament\Schemas\Components\Utilities\Get;
use Filament\Schemas\Components\View;
use Filament\Schemas\Schema;
use Illuminate\Database\Eloquent\Model;

class DistributorProfile extends EditProfile
{
    public function getTitle(): string
    {
        return DistributorContext::isSalesRep()
            ? 'Sales Rep Profile'
            : 'Distributor Profile';
    }

    public function defaultForm(Schema $schema): Schema
    {
        return parent::defaultForm($schema)->inlineLabel(false);
    }

    protected function mutateFormDataBeforeFill(array $data): array
    {
        /** @var User $user */
        $user = $this->getUser();

        if ($user->isDistributor() && $user->distributor) {
            $distributor = $user->distributor;
            $data['business_name'] = $distributor->business_name;
            $data['business_logo'] = $distributor->business_logo;
            $data['industry_type'] = $distributor->industry_type;
            $data['custom_industry'] = $distributor->custom_industry;
            $data['business_contact'] = $distributor->business_contact;
            $data['business_email'] = $distributor->business_email;
            $data['location_address'] = $distributor->location_address;
            $data['personal_email'] = $distributor->personal_email;
        } elseif ($user->isSalesRep() && $user->salesRep) {
            $data['phone'] = $data['phone'] ?: $user->salesRep->phone;
        }

        return $data;
    }

    protected function handleRecordUpdate(Model $record, array $data): Model
    {
        $isDistributorOwner = $record instanceof User && $record->isDistributor();

        $distributorFields = [
            'business_name' => $data['business_name'] ?? null,
            'business_logo' => $data['business_logo'] ?? null,
            'industry_type' => $data['industry_type'] ?? null,
            'custom_industry' => ($data['industry_type'] ?? null) === Bee2BixConstants::OTHER_INDUSTRY_OPTION
                ? ($data['custom_industry'] ?? null)
                : null,
            'business_contact' => $data['business_contact'] ?? null,
            'business_email' => $data['business_email'] ?? null,
            'location_address' => $data['location_address'] ?? null,
            'personal_email' => $data['personal_email'] ?? null,
            'owner_name' => $data['name'] ?? null,
            'personal_contact' => $data['phone'] ?? null,
        ];

        unset(
            $data['business_name'],
            $data['business_logo'],
            $data['industry_type'],
            $data['custom_industry'],
            $data['business_contact'],
            $data['business_email'],
            $data['location_address'],
            $data['personal_email'],
        );

        $updatedUser = parent::handleRecordUpdate($record, $data);

        if ($isDistributorOwner && $updatedUser instanceof User && $updatedUser->distributor) {
            $updatedUser->distributor->update(array_filter(
                $distributorFields,
                fn ($value, $key) => $key === 'business_logo' || $key === 'custom_industry' || filled($value),
                ARRAY_FILTER_USE_BOTH,
            ));
        } elseif ($updatedUser instanceof User && $updatedUser->isSalesRep() && $updatedUser->salesRep) {
            $updatedUser->salesRep->update([
                'name' => $updatedUser->name,
                'email' => $updatedUser->email,
                'phone' => $updatedUser->phone,
            ]);
        }

        return $updatedUser;
    }

    public function form(Schema $schema): Schema
    {
        $isOwner = DistributorContext::isDistributorOwner();

        return $schema
            ->columns(1)
            ->components([
                View::make('filament.profile.distributor-banner')
                    ->columnSpanFull(),

                Section::make('Business Profile & Branding')
                    ->description('Your business name, logo, and contact info appear on invoices, GRNs, and the Shop Owner catalog.')
                    ->visible($isOwner)
                    ->columnSpanFull()
                    ->columns(2)
                    ->schema([
                        FileUpload::make('business_logo')
                            ->label('Business Logo')
                            ->disk(\App\Support\MediaStorage::disk())
                            ->directory('distributor-logos')
                            ->image()
                            ->maxSize(1023)
                            ->acceptedFileTypes(['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'])
                            ->helperText('Optional. PNG, JPG, WEBP, or SVG under 1 MB.')
                            ->columnSpanFull(),

                        TextInput::make('business_name')
                            ->label('Distribution / Business Name')
                            ->required($isOwner)
                            ->maxLength(120),

                        Select::make('industry_type')
                            ->label('Industry Type')
                            ->options(Bee2BixConstants::industryOptions())
                            ->required($isOwner)
                            ->searchable()
                            ->live(),

                        TextInput::make('custom_industry')
                            ->label('Specify Business Type')
                            ->maxLength(100)
                            ->required(fn (Get $get): bool => $isOwner && $get('industry_type') === Bee2BixConstants::OTHER_INDUSTRY_OPTION)
                            ->visible(fn (Get $get): bool => $isOwner && $get('industry_type') === Bee2BixConstants::OTHER_INDUSTRY_OPTION)
                            ->columnSpanFull(),

                        TextInput::make('business_contact')
                            ->label('Business Contact No')
                            ->tel()
                            ->required($isOwner)
                            ->maxLength(25),

                        TextInput::make('business_email')
                            ->label('Business Email')
                            ->email()
                            ->required($isOwner)
                            ->maxLength(120),

                        Textarea::make('location_address')
                            ->label('Warehouse / Business Address')
                            ->required($isOwner)
                            ->rows(2)
                            ->maxLength(255)
                            ->columnSpanFull(),
                    ]),

                Section::make($isOwner ? 'Owner & Portal Account Details' : 'Sales Rep Account Details')
                    ->columnSpanFull()
                    ->columns(2)
                    ->schema([
                        FileUpload::make('avatar')
                            ->label($isOwner ? 'Owner Profile Photo' : 'Profile Photo')
                            ->disk(\App\Support\MediaStorage::disk())
                            ->directory('avatars')
                            ->image()
                            ->avatar()
                            ->maxSize(1023)
                            ->acceptedFileTypes(['image/png', 'image/jpeg', 'image/webp'])
                            ->columnSpanFull(),

                        $this->getNameFormComponent()
                            ->label($isOwner ? 'Owner Name' : 'Full Name'),

                        TextInput::make('phone')
                            ->label($isOwner ? 'Personal Contact No' : 'Contact No')
                            ->tel()
                            ->maxLength(30),

                        $this->getEmailFormComponent()
                            ->label('Portal Login Email'),

                        TextInput::make('personal_email')
                            ->label('Personal Email')
                            ->email()
                            ->visible($isOwner)
                            ->maxLength(120),
                    ]),

                Section::make('Security & Change Password')
                    ->description('Leave password fields blank if you do not want to change your password.')
                    ->columnSpanFull()
                    ->columns(2)
                    ->schema([
                        $this->getPasswordFormComponent()
                            ->label('New Password'),

                        $this->getPasswordConfirmationFormComponent()
                            ->label('Confirm New Password'),

                        $this->getCurrentPasswordFormComponent()
                            ->label('Current Password (Required to confirm email/password changes)')
                            ->columnSpanFull(),
                    ]),
            ]);
    }
}
