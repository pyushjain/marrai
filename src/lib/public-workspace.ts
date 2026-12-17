export function publicWorkspaceOrgId(): string | null {
  const org = process.env.NEXT_PUBLIC_PUBLIC_WORKSPACE_ORG_ID?.trim();
  return org && /^org_[A-Za-z0-9]+$/.test(org) ? org : null;
}

export function publicWorkspaceDomain(): string {
  return process.env.NEXT_PUBLIC_PUBLIC_WORKSPACE_DOMAIN?.trim() || "attio.com";
}

export function publicWorkspaceName(): string {
  return process.env.NEXT_PUBLIC_PUBLIC_WORKSPACE_NAME?.trim() || "Attio";
}

export function isPublicWorkspace(org?: string | null): boolean {
  return Boolean(org && publicWorkspaceOrgId() === org);
}
