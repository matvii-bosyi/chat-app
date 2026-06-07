export type AuthJwtPayload = {
  id: string;
};

// Refresh tokens additionally carry the session id (jti) so we can look up and
// revoke that specific session in the refresh_tokens table.
export type RefreshJwtPayload = {
  id: string;
  jti: string;
};

export type RequestUser = {
  id: string;
};

export type RefreshRequestUser = RequestUser & {
  jti: string;
  refreshToken: string;
};
