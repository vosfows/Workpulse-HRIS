export function shouldResetModalFields(prevOpen: boolean, nextOpen: boolean): boolean {
  return !prevOpen && nextOpen;
}

export type PaginationMeta = {
  page: number;
  totalPages: number;
  startItem: number;
  endItem: number;
  hasPrev: boolean;
  hasNext: boolean;
};

export function buildPaginationMeta(
  page: number,
  pageSize: number,
  total: number
): PaginationMeta {
  const safePageSize = Math.max(1, pageSize);
  const totalPages = Math.max(1, Math.ceil(total / safePageSize));
  const clampedPage = Math.min(Math.max(1, page), totalPages);
  if (total === 0) {
    return {
      page: 1,
      totalPages: 1,
      startItem: 0,
      endItem: 0,
      hasPrev: false,
      hasNext: false,
    };
  }
  const startItem = (clampedPage - 1) * safePageSize + 1;
  const endItem = Math.min(total, clampedPage * safePageSize);
  return {
    page: clampedPage,
    totalPages,
    startItem,
    endItem,
    hasPrev: clampedPage > 1,
    hasNext: clampedPage < totalPages,
  };
}

export async function fetchWithAuthRedirect(
  fetcher: () => Promise<Response>,
  onUnauthorized: () => void
): Promise<Response> {
  const res = await fetcher();
  if (res.status === 401) {
    onUnauthorized();
  }
  return res;
}

export function authFetch(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<Response> {
  return fetchWithAuthRedirect(
    () => fetch(input, init),
    () => {
      if (typeof window !== "undefined" && !window.location.pathname.startsWith("/login")) {
        window.location.replace("/login");
      }
    }
  );
}
