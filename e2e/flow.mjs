// UI helpers for the step-by-step auth flow
// Visitors land on the club homepage; the sign-in screens open from its "선수 전용 입장" button.
export async function enter(page) {
  const btn = page.getByRole('link', { name: '선수 전용 입장' }).first();
  if (await btn.count()) await btn.click();
}
export async function signUp(page, email, pw) {
  await enter(page);
  // with an invite/setup link the e-mail sign-up is the main button; otherwise it is the staff link
  const start = page.getByRole('button', { name: '시작하기', exact: true });
  if (await start.count()) await start.click(); else await page.getByRole('button', { name: '감독·스태프는 이메일로 가입' }).click();
  await page.getByLabel('이메일').fill(email);
  await page.getByRole('button', { name: '다음' }).click();
  await page.getByLabel('비밀번호', { exact: true }).fill(pw);
  await page.getByRole('button', { name: '가입하기' }).click();
}
export async function signIn(page, idOrEmail, pw) {
  await enter(page);
  const link = page.getByRole('button', { name: '이미 계정이 있어요' });
  if (await link.count()) await link.click(); else await page.getByRole('button', { name: '로그인', exact: true }).click();
  await page.getByLabel('아이디', { exact: true }).fill(idOrEmail);
  await page.getByRole('button', { name: '다음' }).click();
  await page.getByLabel('비밀번호', { exact: true }).fill(pw);
  await page.getByRole('button', { name: '로그인' }).click();
}
// click through the first-admin wizard taking every "skip / keep" option
export async function skipWizard(page, name = '테스트 FC') {
  await page.getByText('구단 이름을 정해 주세요').waitFor();
  await page.getByLabel('구단 이름').fill(name);
  await page.getByRole('button', { name: '다음' }).click();
  await page.getByRole('button', { name: /이 명단 그대로|나중에 할게요/ }).click();
  await page.getByRole('button', { name: '아직 없어요' }).click();
  await page.getByRole('button', { name: '다음', exact: true }).click();
  await page.getByRole('button', { name: '다음', exact: true }).click();
  await page.getByRole('button', { name: '구단 홈으로' }).click();
}
