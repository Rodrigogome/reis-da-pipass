import React, { useEffect, useState } from 'react';

interface AdminAuthModalProps {
  onAuthenticated: (token: string) => void;
  onCancel: () => void;
}

interface AdminStatusResponse {
  configured: boolean;
  needsClaim: boolean;
  mode: 'env' | 'local_claim';
  authenticated: boolean;
}

export const AdminAuthModal: React.FC<AdminAuthModalProps> = ({
  onAuthenticated,
  onCancel,
}) => {
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [needsClaim, setNeedsClaim] = useState(false);
  const [mode, setMode] = useState<'env' | 'local_claim'>('local_claim');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const resp = await fetch('/api/admin/status');
        if (!active) return;
        if (!resp.ok) {
          setError('Servidor de autorização indisponível.');
          setLoadingStatus(false);
          return;
        }
        const data = (await resp.json()) as AdminStatusResponse;
        setNeedsClaim(Boolean(data.needsClaim));
        setMode(data.mode ?? 'local_claim');
        setLoadingStatus(false);
      } catch {
        if (!active) return;
        setError('Não foi possível conectar ao servidor de autorização.');
        setLoadingStatus(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmed = password.trim();
    if (trimmed.length < 6) {
      setError('A senha deve ter pelo menos 6 caracteres.');
      return;
    }
    if (needsClaim && trimmed !== confirmPassword.trim()) {
      setError('As senhas não coincidem.');
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = needsClaim ? '/api/admin/claim' : '/api/admin/login';
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: trimmed }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        token?: string;
        error?: string;
      };
      if (!resp.ok || !data.token) {
        if (resp.status === 409 && needsClaim) {
          setNeedsClaim(false);
        }
        setError(data.error ?? 'Falha na autenticação de administrador.');
        setSubmitting(false);
        return;
      }
      onAuthenticated(data.token);
    } catch {
      setError('Erro de conexão ao verificar autorização.');
      setSubmitting(false);
    }
  };

  return (
    <div
      data-testid="admin-auth-modal"
      className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-[#0B121B]/80"
      role="dialog"
      aria-modal="true"
      aria-label="Acesso de Administrador ao Editor F10"
    >
      <div className="w-full max-w-md rounded-xl bg-[#162230] border-2 border-[#EAB308] p-6 shadow-[0_24px_60px_rgba(0,0,0,0.75)] text-[#FFFBEB]">
        <div className="mb-4">
          <div className="text-[11px] font-black uppercase tracking-[0.2em] text-[#FACC15]">
            Área Restrita · Editor de Mapas F10
          </div>
          <h2 className="text-xl font-black tracking-tight mt-0.5">
            {needsClaim
              ? 'Definir Senha de Administrador'
              : 'Autenticação de Administrador'}
          </h2>
          <p className="text-xs text-[#CBD5E1] mt-1 leading-relaxed">
            {needsClaim
              ? 'Primeiro acesso detectado. Crie a senha exclusiva de administrador para habilitar o Editor de Mapas F10 e salvar alterações no servidor.'
              : mode === 'env'
                ? 'Insira a senha de administrador configurada no servidor para abrir o Editor F10.'
                : 'Apenas o administrador autorizado pode editar e salvar o mundo aberto.'}
          </p>
        </div>

        {loadingStatus ? (
          <div className="py-8 text-center text-xs font-bold text-[#FDE68A]">
            Verificando autorização no servidor...
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div>
              <label
                htmlFor="admin-password-input"
                className="block text-xs font-bold text-[#E2E8F0] mb-1"
              >
                {needsClaim ? 'Nova Senha de Admin (mín. 6 caracteres)' : 'Senha de Admin'}
              </label>
              <input
                id="admin-password-input"
                data-testid="admin-password-input"
                type="password"
                autoFocus
                autoComplete={needsClaim ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Digite a senha..."
                className="w-full px-3 py-2.5 rounded-lg bg-[#0F1823] border border-[#334155] focus:border-[#EAB308] outline-none text-sm text-white"
              />
            </div>

            {needsClaim && (
              <div>
                <label
                  htmlFor="admin-confirm-input"
                  className="block text-xs font-bold text-[#E2E8F0] mb-1"
                >
                  Confirmar Senha
                </label>
                <input
                  id="admin-confirm-input"
                  data-testid="admin-confirm-input"
                  type="password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Repita a senha..."
                  className="w-full px-3 py-2.5 rounded-lg bg-[#0F1823] border border-[#334155] focus:border-[#EAB308] outline-none text-sm text-white"
                />
              </div>
            )}

            {error && (
              <div
                data-testid="admin-auth-error"
                className="px-3 py-2 rounded-lg bg-[#7F1D1D]/70 border border-[#EF4444] text-xs font-bold text-[#FECACA]"
              >
                {error}
              </div>
            )}

            <div className="flex items-center gap-2.5 pt-2">
              <button
                type="button"
                data-testid="admin-auth-cancel"
                onClick={onCancel}
                className="flex-1 py-2.5 rounded-lg bg-[#1E2F42] hover:bg-[#293E56] text-[#CBD5E1] font-bold text-sm border border-[#475569] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                data-testid="admin-auth-submit"
                disabled={submitting}
                className="flex-1 py-2.5 rounded-lg bg-[#EAB308] hover:bg-[#FACC15] disabled:opacity-60 text-[#131E29] font-black text-sm border-2 border-[#131E29] cursor-pointer"
              >
                {submitting
                  ? 'Verificando...'
                  : needsClaim
                    ? 'Criar Senha e Entrar'
                    : 'Desbloquear Editor'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
