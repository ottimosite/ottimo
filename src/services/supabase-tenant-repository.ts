export interface WorkspaceRecord {
  id: string
  name: string
  createdBy: string
  createdAt: string
}

export interface WebsiteRecord {
  id: string
  workspaceId: string
  name: string
  url: string
  createdBy: string
  createdAt: string
}

export interface SupabaseTenantRepositoryConfig {
  url: string
  secretKey: string
}

export interface WorkspaceRepository {
  findWorkspaceForUser(userId: string): Promise<WorkspaceRecord | undefined>
  findWebsite(workspaceId: string, websiteId: string): Promise<WebsiteRecord | undefined>
  listWebsites(workspaceId: string): Promise<WebsiteRecord[]>
  createWorkspace(userId: string, name: string): Promise<WorkspaceRecord>
  createWebsite(workspaceId: string, userId: string, name: string, url: string): Promise<WebsiteRecord>
}

export class SupabaseWorkspaceRepository implements WorkspaceRepository {
  constructor(private readonly config: SupabaseTenantRepositoryConfig) {}

  async findWorkspaceForUser(userId: string): Promise<WorkspaceRecord | undefined> {
    // A user can end up with more than one workspace (for example when an
    // earlier onboarding attempt created one and a later verification ran
    // before the first lifecycle was recorded). Returning undefined in that
    // case made every later step provision yet another workspace, so the
    // lifecycle was saved under a fresh empty tenant instead of the workspace
    // that already holds the user's website. Resolve to the earliest-created
    // workspace instead, so verification always lands on the original tenant.
    const workspaces = await this.findWorkspacesForUser(userId)
    return workspaces[0]
  }

  async findWorkspacesForUser(userId: string): Promise<WorkspaceRecord[]> {
    const memberships = await this.request<Array<{ workspace_id: string }>>(
      '/rest/v1/workspace_members?select=workspace_id&user_id=eq.' + encodeURIComponent(userId),
    )
    const workspaceIds = memberships.map(item => item.workspace_id)
    if (workspaceIds.length === 0) return []

    const filter = workspaceIds.map(id => '"' + id.replaceAll('"', '""') + '"').join(',')
    return await this.request<WorkspaceRecord[]>(
      '/rest/v1/workspaces?select=id,name,created_by,created_at&id=in.(' + encodeURIComponent(filter) + ')&order=created_at.asc',
    )
  }

  async listWebsites(workspaceId: string): Promise<WebsiteRecord[]> {
    return this.request<WebsiteRecord[]>(
      '/rest/v1/websites?select=id,workspace_id,name,url,created_by,created_at&workspace_id=eq.' +
      encodeURIComponent(workspaceId) + '&order=created_at.asc&limit=1',
    )
  }

  async findWebsite(workspaceId: string, websiteId: string): Promise<WebsiteRecord | undefined> {
    const websites = await this.request<WebsiteRecord[]>(
      '/rest/v1/websites?select=id,workspace_id,name,url,created_by,created_at&id=eq.' +
      encodeURIComponent(websiteId) + '&workspace_id=eq.' + encodeURIComponent(workspaceId) + '&limit=1',
    )
    return websites[0]
  }

  async createWorkspace(userId: string, name: string): Promise<WorkspaceRecord> {
    const existing = await this.findWorkspaceForUser(userId)
    if (existing) {
      await this.ensureOwnerMembership(existing.id, userId)
      return existing
    }

    const created = await this.request<WorkspaceRecord[]>('/rest/v1/workspaces', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ name: name.trim(), created_by: userId }),
    })
    const workspace = created[0]
    if (!workspace) throw new Error('WORKSPACE_CREATE_FAILED')

    try {
      await this.ensureOwnerMembership(workspace.id, userId)
    } catch (error) {
      try {
        await this.deleteWorkspace(workspace.id)
      } catch {
        // Preserve the original failure; an orphan cleanup failure is observable
        // through the provider logs without masking the provisioning error.
      }
      throw error
    }

    return workspace
  }

  private async ensureOwnerMembership(workspaceId: string, userId: string): Promise<void> {
    const existing = await this.request<Array<{ role: string }>>(
      '/rest/v1/workspace_members?select=role&workspace_id=eq.' +
      encodeURIComponent(workspaceId) + '&user_id=eq.' + encodeURIComponent(userId) + '&limit=1',
    )
    if (existing[0]) return

    const response = await fetch(this.config.url.replace(/\/+$/, '') + '/rest/v1/workspace_members', {
      method: 'POST',
      headers: {
        apikey: this.config.secretKey,
        authorization: 'Bearer ' + this.config.secretKey,
        accept: 'application/json',
        'content-type': 'application/json',
        Prefer: 'return=representation',
      },
      body: JSON.stringify({ workspace_id: workspaceId, user_id: userId, role: 'owner' }),
    })
    if (response.ok) return
    if (response.status === 409) {
      const membership = await this.request<Array<{ role: string }>>(
        '/rest/v1/workspace_members?select=role&workspace_id=eq.' +
        encodeURIComponent(workspaceId) + '&user_id=eq.' + encodeURIComponent(userId) + '&limit=1',
      )
      if (membership[0]) return
    }
    throw new Error('WORKSPACE_MEMBERSHIP_CREATE_FAILED')
  }

  private async deleteWorkspace(workspaceId: string): Promise<void> {
    const response = await fetch(
      this.config.url.replace(/\/+$/, '') + '/rest/v1/workspaces?id=eq.' + encodeURIComponent(workspaceId),
      {
        method: 'DELETE',
        headers: {
          apikey: this.config.secretKey,
          authorization: 'Bearer ' + this.config.secretKey,
          accept: 'application/json',
          Prefer: 'return=minimal',
        },
      },
    )
    if (!response.ok) throw new Error('WORKSPACE_ROLLBACK_FAILED')
  }

  async createWebsite(workspaceId: string, userId: string, name: string, url: string): Promise<WebsiteRecord> {
    const existing = await this.request<WebsiteRecord[]>(
      '/rest/v1/websites?select=id,workspace_id,name,url,created_by,created_at&workspace_id=eq.' +
      encodeURIComponent(workspaceId) + '&url=eq.' + encodeURIComponent(url) + '&limit=1',
    )
    if (existing[0]) return existing[0]

    const created = await this.request<WebsiteRecord[]>('/rest/v1/websites', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        workspace_id: workspaceId,
        name: name.trim(),
        url,
        created_by: userId,
      }),
    })
    const website = created[0]
    if (!website) throw new Error('WEBSITE_CREATE_FAILED')
    return website
  }

  async resolveTenant(userId: string): Promise<string | undefined> {
    const workspace = await this.findWorkspaceForUser(userId)
    return workspace?.id
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const response = await fetch(this.config.url.replace(/\/+$/, '') + path, {
      ...init,
      headers: {
        apikey: this.config.secretKey,
        authorization: 'Bearer ' + this.config.secretKey,
        accept: 'application/json',
        'content-type': 'application/json',
        ...init.headers,
      },
    })
    if (!response.ok) {
      throw new Error('SUPABASE_DATABASE_REQUEST_FAILED')
    }
    return await response.json() as T
  }
}
