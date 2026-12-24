import {
  Avatar,
  Button,
  Card,
  Chip,
  Form,
  Input,
  Label,
  TextField,
  Typography,
} from '@heroui/react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '@/auth/auth-context'
import { ErrorAlert } from '@/components/ErrorAlert'
import { supabase } from '@/lib/supabase'

const BUCKET = 'user-files'
const MAX_BYTES = 5 * 1024 * 1024
const ALLOWED_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif']

/** Signed URLs expire, so private files are never exposed by a permanent link. */
function useSignedUrl(path: string | null | undefined) {
  return useQuery({
    queryKey: ['signed-url', path],
    enabled: !!path,
    staleTime: 50 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path!, 60 * 60)
      if (error) throw error
      return data.signedUrl
    },
  })
}

export function ProfilePage() {
  const { user, profile, aal } = useAuth()
  const navigate = useNavigate()
  const fileInput = useRef<HTMLInputElement>(null)
  const qc = useQueryClient()
  // null = not edited yet, so the field shows the saved name.
  const [draft, setDraft] = useState<string | null>(null)
  const name = draft ?? profile?.display_name ?? ''
  const avatarUrl = useSignedUrl(profile?.avatar_path)

  const save = useMutation({
    mutationFn: async (patch: { display_name?: string; avatar_path?: string }) => {
      const { error } = await supabase.from('profiles').update(patch).eq('id', user!.id)
      if (error) throw error
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['profile'] })
      setDraft(null)
    },
  })

  const upload = useMutation({
    mutationFn: async (file: File) => {
      // Client-side checks are for UX; the bucket's size/MIME limits and RLS policies enforce them.
      if (!ALLOWED_TYPES.includes(file.type))
        throw new Error('Please choose a PNG, JPEG, WebP or GIF.')
      if (file.size > MAX_BYTES) throw new Error('Images must be 5 MB or smaller.')
      const ext = file.type.split('/')[1]
      // Path must start with the user's id: the storage policy only allows that folder.
      const path = `${user!.id}/avatar-${crypto.randomUUID()}.${ext}`
      const { error } = await supabase.storage.from(BUCKET).upload(path, file, {
        contentType: file.type,
      })
      if (error) throw error
      const old = profile?.avatar_path
      await save.mutateAsync({ avatar_path: path })
      if (old) await supabase.storage.from(BUCKET).remove([old])
    },
  })

  function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (file) upload.mutate(file)
    e.target.value = ''
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    save.mutate({ display_name: name.trim() })
  }

  return (
    <section className="space-y-4">
      <Typography.Heading level={1}>Profile</Typography.Heading>
      <Card>
        <Card.Content className="flex flex-col gap-4">
          <div className="flex items-center gap-4">
            <Avatar>
              {avatarUrl.data && <Avatar.Image src={avatarUrl.data} alt="Your avatar" />}
              <Avatar.Fallback>{(profile?.display_name ?? '?').slice(0, 1)}</Avatar.Fallback>
            </Avatar>
            {/* HeroUI has no file picker; a hidden native input is opened by a HeroUI Button. */}
            <input
              ref={fileInput}
              type="file"
              accept={ALLOWED_TYPES.join(',')}
              className="hidden"
              onChange={onFile}
            />
            <Button
              size="sm"
              variant="secondary"
              isDisabled={upload.isPending}
              onPress={() => fileInput.current?.click()}
            >
              {upload.isPending ? 'Uploading…' : 'Change avatar'}
            </Button>
          </div>
          <Typography.Paragraph size="sm" color="muted">
            Signed in as {user?.email} · role: <strong>{profile?.role}</strong>
          </Typography.Paragraph>
          <Form className="flex items-end gap-2" onSubmit={onSubmit}>
            <TextField value={name} onChange={setDraft} maxLength={80} className="grow">
              <Label>Display name</Label>
              <Input />
            </TextField>
            <Button type="submit" isDisabled={save.isPending}>
              Save
            </Button>
          </Form>
        </Card.Content>
      </Card>
      <Card>
        <Card.Header>
          <Card.Title>Two-factor authentication</Card.Title>
          <Card.Description>
            Protect your account with an authenticator app. Required for admin features.
          </Card.Description>
        </Card.Header>
        <Card.Footer className="flex items-center gap-3">
          <Chip color={aal === 'aal2' ? 'success' : 'default'}>
            {aal === 'aal2' ? 'Verified this session' : 'Not verified this session'}
          </Chip>
          <Button size="sm" variant="secondary" onPress={() => navigate('/mfa')}>
            Manage
          </Button>
        </Card.Footer>
      </Card>
      {(save.error || upload.error) && <ErrorAlert error={save.error ?? upload.error} />}
    </section>
  )
}
