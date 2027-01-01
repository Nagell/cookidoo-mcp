// Where CookidooClient gets its access token from.
export interface AccessTokenSource {
  // A valid access token, refreshed first when needed. `rejected` is a token Cookidoo just
  // answered with 401: the source must return a different one or throw.
  accessToken(rejected?: string): Promise<string>;
}
