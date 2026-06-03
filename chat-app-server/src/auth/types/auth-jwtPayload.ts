export type AuthJwtPayload = {
  id: string;
};

export type RequestUser = {
  id: string;
};

export type RefreshRequestUser = RequestUser & {
  refreshToken: string;
};
