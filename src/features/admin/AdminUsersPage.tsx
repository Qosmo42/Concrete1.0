import { Button, Card, Chip, Spinner, Typography } from '@heroui/react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/auth/auth-context'
import { ErrorAlert } from '@/components/ErrorAlert'
import { supabase, type AppRole } from '@/lib/supabase'

const ROLES: AppRole[] = ['user', 'admin']

/**
 * Admin-only page. The route guard hides it from non-admins, but the real protection is
 * in the database: `set_user_role()` refuses callers who are not admins.
 */
export function AdminUsersPage() {
  const { user } = useAuth()
  const qc = useQueryClient()

  const users = useQuery({
    queryKey: ['admin', 'profiles'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, display_name, role, created_at')
        .order('created_at')
      if (error) throw error
      return data
    },
  })

  const setRole = useMutation({
    mutationFn: async ({ id, role }: { id: string; role: AppRole }) => {
      const { error } = await supabase.rpc('set_user_role', { target_user: id, new_role: role })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'profiles'] }),
  })

  return (
    <section className="space-y-4">
      <Typography.Heading level={1}>Users</Typography.Heading>
      {users.isPending && <Spinner aria-label="Loading users" />}
      {(users.error || setRole.error) && <ErrorAlert error={users.error ?? setRole.error} />}
      <div className="grid gap-3">
        {users.data?.map((u) => (
          <Card key={u.id}>
            <Card.Content className="flex flex-row flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="font-medium">{u.display_name ?? u.id}</span>
                <Chip size="sm">{u.role}</Chip>
              </div>
              {u.id === user?.id ? (
                // The database also refuses self-changes; this just avoids offering them.
                <Chip size="sm" color="accent">
                  You
                </Chip>
              ) : (
                <div className="flex gap-1">
                  {ROLES.filter((r) => r !== u.role).map((role) => (
                    <Button
                      key={role}
                      size="sm"
                      variant="secondary"
                      isDisabled={setRole.isPending}
                      onPress={() => setRole.mutate({ id: u.id, role })}
                    >
                      Make {role}
                    </Button>
                  ))}
                </div>
              )}
            </Card.Content>
          </Card>
        ))}
      </div>
    </section>
  )
}
