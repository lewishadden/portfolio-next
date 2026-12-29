/** The pages made for a job application: /for/<company>?t=<token> (utils/roleToken.ts) */
export const rolePath = '/for';
/** Where Lewis makes them */
export const roleBuilderPath = '/for/new';

/** /for and everything under it: addresses that can say who a visitor is */
export const isRolePath = (pathname: string) => /^\/for(\/|$)/.test(pathname);
