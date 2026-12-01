import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { normalizeWhatsapp, whatsappToLoginEmail } from "./phone";
import { registerCustomer, resetCustomerPassword } from "./customer-auth.server";

const date = z.string().regex(/^(?:\\d{4}-\\d{2}-\\d{2}(?:[Tt ].*)?|\\d{2}\\/\\d{2}\\/\\d{4})$/);
const isoDate = z.string().regex(/^\\d{4}-\\d{2}-\\d{2}$/);
const fullName = z.string().trim().min(2).max(120).refine((v) => v.trim().split(/\\s+/).filter(Boolean).length >= 2, "Informe Nome e Sobrenome.");
const customerWhatsapp = z.string().max(30);

async function requireAdmin(context: { supabase: any; userId: string }) {
  const { data, error } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
  if (error || !data) throw new Error("Acesso restrito ao Admin.");
}

async function getAdminClient() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

export const registerCustomerFn = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({
    full_name: fullName, whatsapp: customerWhatsapp, birth_date: isoDate,
    password: z.string().min(6).max(72), accepts_offers: z.boolean().default(false),
  }).parse(d))
  .handler(({ data }) => registerCustomer(data));

export const resetCustomerPasswordFn = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({
    whatsapp: customerWhatsapp, full_name: fullName, birth_date: date,
    new_password: z.string().min(6).max(72),
  }).parse(d))
  .handler(({ data }) => resetCustomerPassword(data));

const adminListCustomersSchema = z.object({});

export const adminListCustomersFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => adminListCustomersSchema.parse(input ?? {}))
  .handler(async ({ context }) => {
    await requireAdmin(context);
    const db = await getAdminClient();
    const [{ data: profiles, error: profileError }, { data: roles, error: roleError }, { data: team, error: teamError }] = await Promise.all([
      db.from("profiles").select("id, full_name, whatsapp, birth_date, created_at").order("created_at", { ascending: false }),
      db.from("user_roles").select("user_id").eq("role", "admin"),
      db.from("team_members").select("user_id"),
    ]);
    if (profileError || roleError || teamError) throw new Error("Não foi possível carregar os clientes.");
    const excluded = new Set([...(roles ?? []).map((r) => r.user_id), ...(team ?? []).map((m) => m.user_id)]);
    return (profiles ?? []).filter((p) => !excluded.has(p.id));
  });

export const adminCreateCustomerFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({
    fullName, whatsapp: customerWhatsapp, birthDate: isoDate, password: z.string().min(6).max(72),
  }).parse(input))
  .handler(async ({ data, context }) => {
    await requireAdmin(context);
    const normalized = normalizeWhatsapp(data.whatsapp);
    if (!normalized) throw new Error("WhatsApp inválido.");
    const result = await registerCustomer({
      full_name: data.fullName.trim(), whatsapp: normalized, birth_date: data.birthDate, password: data.password, accepts_offers: false,
    });
    if (!result.success) throw new Error(result.error);
    return { ok: true };
  });

export const adminUpdateCustomerFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({
    customerId: z.string().uuid(), fullName, whatsapp: customerWhatsapp, birthDate: isoDate, password: z.string().min(6).max(72).optional(),
  }).parse(input))
  .handler(async ({ data, context }) => {
    await requireAdmin(context);
    const db = await getAdminClient();
    const normalized = normalizeWhatsapp(data.whatsapp);
    if (!normalized) throw new Error("WhatsApp inválido.");
    const { data: existing, error: lookupError } = await db.from("profiles").select("id").eq("whatsapp", normalized).neq("id", data.customerId).maybeSingle();
    if (lookupError) throw new Error("Não foi possível verificar o WhatsApp.");
    if (existing) throw new Error("Este WhatsApp já está cadastrado.");
    const { data: profile, error: profileError } = await db.from("profiles").select("id").eq("id", data.customerId).maybeSingle();
    if (profileError || !profile) throw new Error("Cliente não encontrado.");
    const { data: role } = await db.from("user_roles").select("role").eq("user_id", data.customerId).eq("role", "admin").maybeSingle();
    const { data: member } = await db.from("team_members").select("user_id").eq("user_id", data.customerId).maybeSingle();
    if (role || member) throw new Error("Não é permitido alterar uma conta Admin ou da equipe por esta função.");
    const { error: authError } = await db.auth.admin.updateUserById(data.customerId, {
      email: whatsappToLoginEmail(normalized),
      user_metadata: { full_name: data.fullName.trim(), whatsapp: normalized },
      ...(data.password ? { password: data.password } : {}),
    });
    if (authError) throw new Error("Não foi possível atualizar os dados de autenticação.");
    const { error: updateError } = await db.from("profiles").update({ full_name: data.fullName.trim(), whatsapp: normalized, birth_date: data.birthDate }).eq("id", data.customerId);
    if (updateError) throw new Error("Autenticação atualizada, mas falhou a atualização do perfil.");
    return { ok: true };
  });

export const adminDeleteCustomerFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ customerId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await requireAdmin(context);
    const db = await getAdminClient();
    const [{ data: role }, { data: member }, { data: profile }] = await Promise.all([
      db.from("user_roles").select("user_id").eq("user_id", data.customerId).eq("role", "admin").maybeSingle(),
      db.from("team_members").select("user_id").eq("user_id", data.customerId).maybeSingle(),
      db.from("profiles").select("id").eq("id", data.customerId).maybeSingle(),
    ]);
    if (role || member) throw new Error("Exclusão bloqueada: este usuário é Admin ou membro da equipe.");
    if (!profile) throw new Error("Cliente não encontrado.");
    const { error } = await db.auth.admin.deleteUser(data.customerId);
    if (error) throw new Error("Não foi possível excluir o cliente do Auth.");
    return { ok: true };
  });

export const adminResetAllCustomersFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ confirmation: z.literal("ZERAR CLIENTES") }).parse(input))
  .handler(async ({ data, context }) => {
    await requireAdmin(context);
    const db = await getAdminClient();
    const [{ data: admins, error: roleError }, { data: team, error: teamError }] = await Promise.all([
      db.from("user_roles").select("user_id").eq("role", "admin"),
      db.from("team_members").select("user_id"),
    ]);
    if (roleError || teamError) throw new Error("Não foi possível identificar as contas protegidas.");
    const protectedIds = new Set([...(admins ?? []).map((r) => r.user_id), ...(team ?? []).map((m) => m.user_id)]);
    const { data: profiles, error: profileListError } = await db.from("profiles").select("id");
    if (profileListError) throw new Error("Falha ao listar perfis. Nenhum reset foi iniciado.");
    const customerProfileIds = (profiles ?? []).map((profile) => profile.id).filter((id) => !protectedIds.has(id));
    const customerIds = new Set<string>();
    let page = 0;
    while (true) {
      const { data: users, error } = await db.auth.admin.listUsers({ page: page + 1, perPage: 1000 });
      if (error) throw new Error("Falha ao listar contas Auth. Nenhum reset foi iniciado.");
      const listedAuthIds = new Set(users.users.map((user) => user.id));
      for (const id of customerProfileIds) {
        if (listedAuthIds.has(id)) customerIds.add(id);
      }
      if (users.users.length < 1000) break;
      page += 1;
    }
    // Explicitly leave orders table untouched. Delete customer profiles first, then their Auth accounts.
    const ids = [...customerIds];
    if (!ids.length) return { deleted: 0 };
    for (let i = 0; i < ids.length; i += 100) {
      const chunk = ids.slice(i, i + 100);
      const { error } = await db.from("profiles").delete().in("id", chunk);
      if (error) throw new Error("Falha ao remover perfis de clientes. O reset foi interrompido.");
    }
    for (const id of ids) {
      const { error } = await db.auth.admin.deleteUser(id);
      if (error) throw new Error("Falha ao remover uma conta Auth. O reset foi interrompido.");
    }
    return { deleted: ids.length };
  });
