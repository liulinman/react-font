export interface UserInfo {
  id: number;
  username: string;
  displayName?: string | null;
  avatar?: string | null;
  email?: string;
  createTime: string;
  updateTime: string;
}

export interface RegisterParams extends CaptchaAnswer {
  username: string;
  password: string;
}

export interface CaptchaAnswer {
  captchaId: string;
  captchaCode: string;
}

export interface LoginParams {
  username: string;
  password: string;
  captchaId?: string;
  captchaCode?: string;
}

export interface LoginResponse {
  user: UserInfo;
}

export interface ApiResponse<T = unknown> {
  code: number;
  message: string;
  data: T | null;
}
