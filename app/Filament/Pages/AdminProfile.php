<?php

namespace App\Filament\Pages;

use Filament\Auth\Pages\EditProfile;
use Filament\Forms\Components\FileUpload;
use Filament\Forms\Components\TextInput;
use Filament\Schemas\Components\Section;
use Filament\Schemas\Components\View;
use Filament\Schemas\Schema;

class AdminProfile extends EditProfile
{
    protected static ?string $title = 'My Profile';

    public function defaultForm(Schema $schema): Schema
    {
        return parent::defaultForm($schema)->inlineLabel(false);
    }

    public function form(Schema $schema): Schema
    {
        return $schema
            ->columns(1)
            ->components([
                View::make('filament.profile.admin-banner')
                    ->columnSpanFull(),

                Section::make('Super Admin Account Details')
                    ->description('Update your profile photo, display name, contact number, and sign-in email.')
                    ->columnSpanFull()
                    ->columns(2)
                    ->schema([
                        FileUpload::make('avatar')
                            ->label('Profile Photo')
                            ->disk(\App\Support\MediaStorage::disk())
                            ->directory('avatars')
                            ->image()
                            ->avatar()
                            ->maxSize(1023)
                            ->acceptedFileTypes(['image/png', 'image/jpeg', 'image/webp'])
                            ->helperText('Optional. Square image under 1 MB.')
                            ->columnSpanFull(),

                        $this->getNameFormComponent()
                            ->label('Full Name'),

                        TextInput::make('phone')
                            ->label('Contact Phone')
                            ->tel()
                            ->maxLength(30)
                            ->placeholder('+94 77 000 2027'),

                        $this->getEmailFormComponent()
                            ->label('Login Email Address')
                            ->columnSpanFull(),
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
