<script setup lang="ts">
import { Form, Head } from '@inertiajs/vue3';
import { ref } from 'vue';
import InputError from '@/components/InputError.vue';
import PasswordRequirements from '@/components/PasswordRequirements.vue';
import PasswordInput from '@/components/PasswordInput.vue';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Spinner } from '@/components/ui/spinner';
import { update } from '@/routes/password';

defineOptions({
    layout: {
        title: 'Buat kata sandi baru',
        description: 'Pilih kata sandi baru agar kamu bisa masuk kembali.',
    },
});

const props = defineProps<{
    token: string;
    email: string;
    passwordRules: string;
}>();

const inputEmail = ref(props.email);
</script>

<template>
    <Head title="Buat Kata Sandi Baru" />

    <Form
        v-bind="update.form()"
        :transform="(data) => ({ ...data, token, email })"
        :reset-on-success="['password', 'password_confirmation']"
        v-slot="{ errors, processing }"
    >
        <div class="grid gap-6">
            <div class="grid gap-2">
                <Label for="email">Alamat email</Label>
                <Input
                    id="email"
                    type="email"
                    name="email"
                    :aria-invalid="Boolean(errors.email)"
                    :aria-describedby="errors.email ? 'email-error' : undefined"
                    autocomplete="email"
                    v-model="inputEmail"
                    class="mt-1 block w-full"
                    readonly
                />
                <InputError
                    id="email-error"
                    :message="errors.email"
                    class="mt-2"
                />
            </div>

            <div class="grid gap-2">
                <Label for="password">Kata Sandi</Label>
                <PasswordInput
                    id="password"
                    name="password"
                    :aria-invalid="Boolean(errors.password)"
                    :aria-describedby="
                        errors.password
                            ? 'password-hint password-error'
                            : 'password-hint'
                    "
                    autocomplete="new-password"
                    class="mt-1 block w-full"
                    placeholder="Kata sandi baru"
                    :passwordrules="passwordRules"
                />
                <PasswordRequirements
                    id="password-hint"
                    :rules="passwordRules"
                />
                <InputError id="password-error" :message="errors.password" />
            </div>

            <div class="grid gap-2">
                <Label for="password_confirmation"> Ulangi kata sandi </Label>
                <PasswordInput
                    id="password_confirmation"
                    name="password_confirmation"
                    :aria-invalid="Boolean(errors.password_confirmation)"
                    :aria-describedby="
                        errors.password_confirmation
                            ? 'password_confirmation-error'
                            : undefined
                    "
                    autocomplete="new-password"
                    class="mt-1 block w-full"
                    placeholder="Konfirmasi kata sandi"
                    :passwordrules="passwordRules"
                />
                <InputError
                    id="password_confirmation-error"
                    :message="errors.password_confirmation"
                />
            </div>

            <Button
                type="submit"
                class="mt-4 w-full"
                :disabled="processing"
                data-test="reset-password-button"
            >
                <Spinner v-if="processing" />
                {{ processing ? 'Menyimpan…' : 'Simpan kata sandi' }}
            </Button>
        </div>
    </Form>
</template>
