import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useRef,
  ReactNode,
  useCallback,
} from "react";
import { useMutation } from "@font/api";
import {
  accountUpdateAvatar,
  accountUpdateDisplayName,
  getCurrentUser,
  userLogin,
  userLogout,
  userRegister,
} from "@/server/user/user";
import type {
  UserInfo,
  CaptchaAnswer,
} from "@/server/user/user.type";
import { message } from "antd";
import { isNativeApp } from "@/native/runtime";
import { isMobileJournal } from "@/writing/journal/mobileJournalRoute";
import { notifySessionChange, observeSessionChange } from "./sessionChange";

export type AccountLock = "checking" | "changed" | "expired" | "offline";

function sessionRejected(reason: unknown) {
  const e = reason as { code?: unknown; status?: unknown; statusCode?: unknown };
  return [e?.code, e?.status, e?.statusCode].some((value) =>
    [4001, 4003, 401, 403].includes(Number(value)),
  );
}

interface ApiError {
  code?: number | string;
  message?: string;
  data?: unknown;
}

interface AuthContextType {
  user: UserInfo | null;
  loading: boolean;
  isAuthenticated: boolean;
  accountLock: AccountLock | null;
  login: (
    username: string,
    password: string,
    captcha?: CaptchaAnswer,
  ) => Promise<UserInfo>;
  register: (
    username: string,
    password: string,
    captcha: CaptchaAnswer,
  ) => Promise<Pick<UserInfo, "id" | "username">>;
  logout: () => Promise<void>;
  checkAuth: () => Promise<void>;
  updateDisplayName: (name: string) => Promise<void>;
  updateAvatar: (file: File) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
};

interface AuthProviderProps {
  children: ReactNode;
}

export const AuthProvider: React.FC<AuthProviderProps> = ({ children }) => {
  const [user, setUser] = useState<UserInfo | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  // Pin this document to its original owner. A different cookie must never
  // silently switch a running exercise or reuse an editor for another user.
  const owner = useRef<number | null>(null);
  const generation = useRef(0);
  const pending = useRef(false);
  const changing = useRef(false);
  const signedOut = useRef(false);
  const [accountLock, setAccountLock] = useState<AccountLock | null>(null);
  const lock = useRef<AccountLock | null>(null);
  const protect = useCallback((next: AccountLock | null) => {
    lock.current = next;
    setAccountLock(next);
  }, []);
  const accept = useCallback((next: UserInfo | null) => {
    owner.current = next?.id ?? null;
    setUser(next);
    protect(null);
  }, [protect]);

  const { mutateAsync: checkCurrentUser } = useMutation(({ quiet }: { quiet: boolean }) => ({
    ...getCurrentUser(),
    config: {
      suppressErrorMessage: quiet || /^\/login\/?$/i.test(window.location.pathname),
      ...(quiet && { timeout: 10000 }),
    },
  }), { networkMode: "always" });

  const { mutateAsync: loginMutation } = useMutation(userLogin, {});
  const { mutateAsync: registerMutation } = useMutation(userRegister, {
    onSuccess: () => {
      message.success("注册成功");
    },
    onError: (error: ApiError) => {
      // 错误文案已由 axios 响应拦截器统一展示，此处不再重复
      throw error;
    },
  });

  const { mutateAsync: logoutMutation } = useMutation(userLogout, {});

  const { mutateAsync: saveAvatar } = useMutation(accountUpdateAvatar);

  const updateAvatar = async (file: File) => {
    const { id, avatar } = await saveAvatar(file);
    setUser((current) => current?.id === id ? { ...current, avatar } : current);
  };

  const { mutateAsync: saveDisplayName } = useMutation(accountUpdateDisplayName);

  const updateDisplayName = async (name: string) => {
    const { id, displayName } = await saveDisplayName(name);
    setUser((current) => current?.id === id ? { ...current, displayName } : current);
  };

  const invalidate = useCallback(() => {
    ++generation.current;
    pending.current = false;
  }, []);

  const verify = useCallback(async (trigger: "check" | "focus" | "signal") => {
    if (changing.current || signedOut.current) return;
    const previous = owner.current;
    if (trigger === "focus" && (pending.current || !previous)) return;
    const id = ++generation.current;
    pending.current = true;
    if (previous && (trigger === "signal" || lock.current)) protect("checking");
    try {
      const current = await checkCurrentUser({ quiet: !!previous });
      if (id !== generation.current) return;
      if (!previous) accept(current?.id ? current : null);
      else if (!current?.id) protect("expired");
      else if (current.id !== previous) protect("changed");
      else {
        protect(null);
      }
    } catch (error) {
      if (id !== generation.current) return;
      if (!previous || isNativeApp()) accept(null);
      else if (sessionRejected(error)) protect("expired");
      else if (lock.current) protect("offline");
      // Transient network errors on focus must not drop an active draft.
    } finally {
      if (id === generation.current) {
        pending.current = false;
        setLoading(false);
      }
    }
  }, [accept, checkCurrentUser, protect]);

  const checkAuth = useCallback(() => verify("check"), [verify]);

  const login = async (
    username: string,
    password: string,
    captcha?: CaptchaAnswer,
  ): Promise<UserInfo> => {
    const id = ++generation.current;
    changing.current = true;
    pending.current = false;
    try {
      const result = await loginMutation({ username, password, ...captcha });
      if (id !== generation.current) throw new Error("登录状态已变化，请重新登录");
      signedOut.current = false;
      accept(result.user);
      if (!isNativeApp()) notifySessionChange();
      return result.user;
    } finally {
      if (id === generation.current) {
        changing.current = false;
        setLoading(false);
      }
    }
  };

  const register = async (
    username: string,
    password: string,
    captcha: CaptchaAnswer,
  ): Promise<Pick<UserInfo, "id" | "username">> => {
    return registerMutation({ username, password, ...captcha });
  };

  const logout = async (): Promise<void> => {
    const id = ++generation.current;
    changing.current = true;
    pending.current = false;
    signedOut.current = true;
    try {
      await logoutMutation();
    } finally {
      if (id === generation.current) {
        changing.current = false;
        accept(null);
        setLoading(false);
        if (!isNativeApp()) notifySessionChange();
      }
    }
  };

  useEffect(() => {
    void checkAuth();
    const stop = isNativeApp() ? undefined : observeSessionChange((changed) => {
      const path = window.location.pathname;
      if (!/^\/englishWorld\/journal\/*$/i.test(path) && !isMobileJournal(path)) return;
      if (owner.current || (changed && pending.current)) {
        void verify(changed ? "signal" : "focus");
      }
    });
    return () => {
      invalidate();
      stop?.();
    };
  }, [checkAuth, invalidate, verify]);

  const value: AuthContextType = {
    user,
    loading,
    isAuthenticated: !!user && !accountLock,
    accountLock,
    login,
    register,
    logout,
    checkAuth,
    updateAvatar,
    updateDisplayName,
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
};
