import { HttpResponse, http } from 'msw';

export interface StubReopenRefusal {
  type: string;
  message: string;

  // Refuses the first reopen alone, and lets each later one reach the fake.
  once?: boolean;
}

// GitHub answers a refused GraphQL request with HTTP 200 and the reason in `errors`.
export function createStubReopenRefusal(refusal: StubReopenRefusal) {
  return http.post(
    async (info) => {
      const body = await info.request.clone().text();

      return body.includes('unresolveReviewThread');
    },
    () =>
      HttpResponse.json({
        data: null,
        errors: [{ type: refusal.type, message: refusal.message }],
      }),
    { once: refusal.once ?? false },
  );
}
