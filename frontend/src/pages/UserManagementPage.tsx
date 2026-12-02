import React, { useEffect, useState } from "react";
import { Check, Copy, KeyRound, Shield, UserCheck, UserPlus, Users } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { api } from "@/services/api";
import type { ManagedUser, RoleType, StoreInfo, UserInvitation } from "@/types/api";

interface UserManagementPageProps {
  stores: StoreInfo[];
  currentUserId: number;
}

const ROLE_DISPLAY: Record<RoleType, string> = {
  store_manager: "Store Manager",
  regional_manager: "Regional Manager",
  admin: "Admin / Data Analyst",
};

export function UserManagementPage({ stores, currentUserId }: UserManagementPageProps) {
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [invitations, setInvitations] = useState<UserInvitation[]>([]);
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState<"invite" | "direct">("invite");

  // Form state
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<RoleType>("store_manager");
  const [selectedStores, setSelectedStores] = useState<string[]>(
    stores[0]?.store_id ? [stores[0].store_id] : ["STR-001"]
  );

  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  // Edit user state
  const [editingUser, setEditingUser] = useState<ManagedUser | null>(null);
  const [editRole, setEditRole] = useState<RoleType>("store_manager");
  const [editStores, setEditStores] = useState<string[]>([]);

  const loadData = async () => {
    setLoading(true);
    try {
      const [uRes, iRes] = await Promise.all([api.listUsers(), api.listInvitations()]);
      setUsers(uRes.users);
      setInvitations(iRes.invitations);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData().catch(() => {});
  }, []);

  const handleRoleChange = (nextRole: RoleType) => {
    setRole(nextRole);
    if (nextRole === "admin") {
      setSelectedStores(["*"]);
    } else if (nextRole === "store_manager") {
      const first = selectedStores.find((s) => s !== "*") || stores[0]?.store_id || "STR-001";
      setSelectedStores([first]);
    } else {
      const clean = selectedStores.filter((s) => s !== "*");
      setSelectedStores(clean.length ? clean : [stores[0]?.store_id || "STR-001"]);
    }
  };

  const toggleStore = (sid: string, target: "create" | "edit") => {
    if (target === "create") {
      if (role === "store_manager") {
        setSelectedStores([sid]);
      } else {
        setSelectedStores((prev) =>
          prev.includes(sid) ? prev.filter((x) => x !== sid) : [...prev.filter((x) => x !== "*"), sid]
        );
      }
    } else {
      if (editRole === "store_manager") {
        setEditStores([sid]);
      } else {
        setEditStores((prev) =>
          prev.includes(sid) ? prev.filter((x) => x !== sid) : [...prev.filter((x) => x !== "*"), sid]
        );
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      const storesPayload = role === "admin" ? ["*"] : selectedStores;
      if (mode === "invite") {
        const res = await api.issueInvitation({
          email: email.trim(),
          display_name: displayName.trim(),
          role,
          assigned_stores: storesPayload,
        });
        setFeedback({
          kind: "success",
          text: `Invitation code ${res.invitation.invite_code} issued for ${res.invitation.email}. Share this code so the employee can set their password.`,
        });
      } else {
        await api.createUser({
          email: email.trim(),
          display_name: displayName.trim(),
          password,
          role,
          assigned_stores: storesPayload,
        });
        setFeedback({
          kind: "success",
          text: `Employee account created for ${email.trim()} (${ROLE_DISPLAY[role]}).`,
        });
      }
      setEmail("");
      setDisplayName("");
      setPassword("");
      await loadData();
    } catch (err) {
      setFeedback({
        kind: "error",
        text: err instanceof Error ? err.message : "Operation failed.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (u: ManagedUser) => {
    setFeedback(null);
    try {
      await api.updateUser(u.id, { is_active: !u.is_active });
      await loadData();
    } catch (err) {
      setFeedback({
        kind: "error",
        text: err instanceof Error ? err.message : "Failed to update user status.",
      });
    }
  };

  const startEdit = (u: ManagedUser) => {
    setEditingUser(u);
    setEditRole(u.role);
    setEditStores(u.assigned_stores);
  };

  const saveEdit = async () => {
    if (!editingUser) return;
    setFeedback(null);
    try {
      await api.updateUser(editingUser.id, {
        role: editRole,
        assigned_stores: editRole === "admin" ? ["*"] : editStores,
      });
      setEditingUser(null);
      setFeedback({ kind: "success", text: `Updated access for ${editingUser.email}.` });
      await loadData();
    } catch (err) {
      setFeedback({
        kind: "error",
        text: err instanceof Error ? err.message : "Failed to update access.",
      });
    }
  };

  const copyCode = (code: string) => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 1800);
  };

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          role={feedback.kind === "error" ? "alert" : "status"}
          className={`rounded-2xl border px-4 py-3 text-xs font-medium ${
            feedback.kind === "error"
              ? "border-[#E98B45]/60 bg-[#E98B45]/10 text-[#9A4B12]"
              : "border-[#1B3540]/25 bg-[#FFFFFF] text-[#1B3540]"
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Issue Invite or Create Account */}
        <Card className="lg:col-span-5">
          <CardHeader>
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#1B3540] text-[#E98B45]">
                <UserPlus className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <CardTitle>Employee Onboarding</CardTitle>
                <CardDescription>
                  Issue single-use invites or create accounts with strict role &amp; store bounds
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="mb-4 grid grid-cols-2 rounded-xl border border-[#E8ECEB] bg-[#F5F3EF] p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setMode("invite")}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 cursor-pointer ${
                  mode === "invite" ? "bg-[#FFFFFF] text-[#1B3540] shadow-xs" : "text-[#5B6468]"
                }`}
              >
                <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                Issue Invite
              </button>
              <button
                type="button"
                onClick={() => setMode("direct")}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 cursor-pointer ${
                  mode === "direct" ? "bg-[#FFFFFF] text-[#1B3540] shadow-xs" : "text-[#5B6468]"
                }`}
              >
                <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Create Account
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#202426]">Employee Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="employee@phantomguard.demo"
                  className="mt-1 w-full rounded-xl border border-[#E8ECEB] px-3 py-2 text-xs focus:border-[#1B3540] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#202426]">Full Name</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Priya Sharma"
                  className="mt-1 w-full rounded-xl border border-[#E8ECEB] px-3 py-2 text-xs focus:border-[#1B3540] focus:outline-none"
                />
              </div>

              {mode === "direct" && (
                <div>
                  <label className="block text-xs font-semibold text-[#202426]">
                    Initial Password (8+ chars, letter &amp; number)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 8 characters"
                    className="mt-1 w-full rounded-xl border border-[#E8ECEB] px-3 py-2 text-xs focus:border-[#1B3540] focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#202426]">Assigned Role</label>
                <select
                  value={role}
                  onChange={(e) => handleRoleChange(e.target.value as RoleType)}
                  className="mt-1 w-full rounded-xl border border-[#E8ECEB] bg-[#FFFFFF] px-3 py-2 text-xs focus:border-[#1B3540] focus:outline-none"
                >
                  <option value="store_manager">Store Manager (1 Assigned Store)</option>
                  <option value="regional_manager">Regional Manager (Assigned Stores)</option>
                  <option value="admin">Admin / Data Analyst (Full System)</option>
                </select>
              </div>

              {role !== "admin" && (
                <div>
                  <label className="block text-xs font-semibold text-[#202426]">
                    {role === "store_manager" ? "Assigned Store (Select 1)" : "Assigned Stores (Multi-select)"}
                  </label>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {stores.map((s) => {
                      const active = selectedStores.includes(s.store_id);
                      return (
                        <button
                          key={s.store_id}
                          type="button"
                          onClick={() => toggleStore(s.store_id, "create")}
                          className={`rounded-lg border px-2.5 py-1 font-mono-num text-[11px] font-semibold transition-colors cursor-pointer ${
                            active
                              ? "border-[#1B3540] bg-[#1B3540] text-[#FFFFFF]"
                              : "border-[#E8ECEB] bg-[#F5F3EF]/60 text-[#202426] hover:border-[#1B3540]"
                          }`}
                        >
                          {s.store_id}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <Button type="submit" disabled={submitting} className="w-full mt-2">
                {submitting
                  ? "Saving..."
                  : mode === "invite"
                  ? "Generate Single-Use Invite Code"
                  : "Create Employee Account"}
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Right: Active Users & Invitations */}
        <div className="space-y-6 lg:col-span-7">
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2.5">
                <Users className="h-4 w-4 text-[#1B3540]" aria-hidden="true" />
                <div>
                  <CardTitle>Authorized Accounts ({users.length})</CardTitle>
                  <CardDescription>Manage roles, store assignments, and active status</CardDescription>
                </div>
              </div>
            </CardHeader>
            <div tabIndex={0} role="region" aria-label="Authorized user accounts" className="table-wrapper">
              <table className="w-full min-w-[600px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E8ECEB] bg-[#F5F3EF]/70 text-[11px] font-semibold text-[#5B6468]">
                    <th scope="col" className="px-4 py-3">User</th>
                    <th scope="col" className="px-3 py-3">Role</th>
                    <th scope="col" className="px-3 py-3">Store Access</th>
                    <th scope="col" className="px-3 py-3">Status</th>
                    <th scope="col" className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8ECEB]">
                  {loading && users.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-[#5B6468]">
                        Loading accounts...
                      </td>
                    </tr>
                  ) : (
                    users.map((u) => (
                      <tr key={u.id} className="hover:bg-[#F5F3EF]/50">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-[#1B3540]">{u.display_name}</div>
                          <div className="text-[11px] text-[#5B6468]">{u.email}</div>
                        </td>
                        <td className="px-3 py-3">
                          <Badge
                            variant={
                              u.role === "admin" ? "teal" : u.role === "regional_manager" ? "medium" : "high"
                            }
                          >
                            {ROLE_DISPLAY[u.role]}
                          </Badge>
                        </td>
                        <td className="px-3 py-3 font-mono-num text-[11px] text-[#202426]">
                          {u.assigned_stores.includes("*") ? "ALL STORES" : u.assigned_stores.join(", ")}
                        </td>
                        <td className="px-3 py-3">
                          <Badge variant={u.is_active ? "outline" : "low"}>
                            {u.is_active ? "Active" : "Disabled"}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap space-x-1.5">
                          <Button size="sm" variant="outline" onClick={() => startEdit(u)}>
                            Edit Access
                          </Button>
                          {u.id !== currentUserId && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => handleToggleActive(u)}
                            >
                              {u.is_active ? "Disable" : "Enable"}
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>

          {editingUser && (
            <Card className="border-[#1B3540]">
              <CardHeader>
                <div className="flex items-center gap-2">
                  <Shield className="h-4 w-4 text-[#E98B45]" aria-hidden="true" />
                  <CardTitle>Edit Access — {editingUser.email}</CardTitle>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-[#202426]">Role</label>
                  <select
                    value={editRole}
                    disabled={editingUser.id === currentUserId}
                    onChange={(e) => {
                      const next = e.target.value as RoleType;
                      setEditRole(next);
                      if (next === "admin") setEditStores(["*"]);
                      else if (next === "store_manager") {
                        setEditStores([editStores.find((s) => s !== "*") || stores[0]?.store_id || "STR-001"]);
                      } else {
                        const clean = editStores.filter((s) => s !== "*");
                        setEditStores(clean.length ? clean : [stores[0]?.store_id || "STR-001"]);
                      }
                    }}
                    className="mt-1 w-full rounded-xl border border-[#E8ECEB] px-3 py-2 text-xs"
                  >
                    <option value="store_manager">Store Manager</option>
                    <option value="regional_manager">Regional Manager</option>
                    <option value="admin">Admin / Data Analyst</option>
                  </select>
                </div>

                {editRole !== "admin" && (
                  <div>
                    <label className="block text-xs font-semibold text-[#202426]">Assigned Stores</label>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {stores.map((s) => {
                        const active = editStores.includes(s.store_id);
                        return (
                          <button
                            key={s.store_id}
                            type="button"
                            onClick={() => toggleStore(s.store_id, "edit")}
                            className={`rounded-lg border px-2.5 py-1 font-mono-num text-[11px] font-semibold cursor-pointer ${
                              active
                                ? "border-[#1B3540] bg-[#1B3540] text-[#FFFFFF]"
                                : "border-[#E8ECEB] bg-[#F5F3EF]/60 text-[#202426]"
                            }`}
                          >
                            {s.store_id}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="flex gap-2">
                  <Button onClick={saveEdit}>Save Changes</Button>
                  <Button variant="outline" onClick={() => setEditingUser(null)}>
                    Cancel
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <div>
                <CardTitle>Employee Invitations ({invitations.length})</CardTitle>
                <CardDescription>
                  Share pending invite codes with employees to activate via the Login screen
                </CardDescription>
              </div>
            </CardHeader>
            <div tabIndex={0} role="region" aria-label="Employee invitations" className="table-wrapper">
              <table className="w-full min-w-[540px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E8ECEB] bg-[#F5F3EF]/70 text-[11px] font-semibold text-[#5B6468]">
                    <th scope="col" className="px-4 py-2.5">Email</th>
                    <th scope="col" className="px-3 py-2.5">Assigned Role &amp; Stores</th>
                    <th scope="col" className="px-3 py-2.5">Invite Code</th>
                    <th scope="col" className="px-4 py-2.5 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8ECEB]">
                  {invitations.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-6 text-center text-[#5B6468]">
                        No invitations issued yet.
                      </td>
                    </tr>
                  ) : (
                    invitations.map((inv) => (
                      <tr key={inv.invite_code}>
                        <td className="px-4 py-2.5">
                          <div className="font-medium text-[#202426]">{inv.email}</div>
                          <div className="text-[11px] text-[#5B6468]">{inv.display_name}</div>
                        </td>
                        <td className="px-3 py-2.5">
                          <span className="font-semibold text-[#373052]">{ROLE_DISPLAY[inv.role]}</span>
                          <span className="ml-1.5 font-mono-num text-[11px] text-[#5B6468]">
                            ({inv.assigned_stores.includes("*") ? "ALL" : inv.assigned_stores.join(", ")})
                          </span>
                        </td>
                        <td className="px-3 py-2.5">
                          <button
                            type="button"
                            onClick={() => copyCode(inv.invite_code)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E8ECEB] bg-[#F5F3EF] px-2 py-1 font-mono-num text-[11px] font-semibold text-[#1B3540] hover:bg-[#E8ECEB] cursor-pointer"
                          >
                            {inv.invite_code}
                            {copiedCode === inv.invite_code ? (
                              <Check className="h-3 w-3 text-[#E98B45]" aria-hidden="true" />
                            ) : (
                              <Copy className="h-3 w-3 text-[#5B6468]" aria-hidden="true" />
                            )}
                          </button>
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <Badge variant={inv.accepted_at ? "teal" : "high"}>
                            {inv.accepted_at ? "Accepted" : "Pending"}
                          </Badge>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
