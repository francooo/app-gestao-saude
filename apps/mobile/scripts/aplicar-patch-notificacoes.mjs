// Garante o patch do expo-notifications (foto da pessoa na notificacao) no
// build da EAS. Roda pelo gancho `eas-build-post-install`, que a EAS executa
// depois do prebuild e da reinstalacao das dependencias, logo antes do Gradle.
//
// O pnpm ja deveria aplicar o patch (patchedDependencies), mas o APK 0.4.0
// saiu sem ele. Aqui: se o arquivo ja tem o patch, nao faz nada; se nao tem,
// aplica com `patch` e confere. Falha o build se nao conseguir.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const aqui = dirname(fileURLToPath(import.meta.url));
const raiz = resolve(aqui, '..', '..', '..');
const arquivoDoPatch = join(raiz, 'patches', 'expo-notifications@57.0.20.patch');
const require = createRequire(join(aqui, '..', 'package.json'));
const pacote = dirname(require.resolve('expo-notifications/package.json'));
const alvo = join(
  pacote,
  'android/src/main/java/expo/modules/notifications/notifications/presentation/builders/ExpoNotificationBuilder.kt',
);
const MARCA = 'avatarArquivo';

const temPatch = () => readFileSync(alvo, 'utf8').includes(MARCA);

const versao = JSON.parse(readFileSync(join(pacote, 'package.json'), 'utf8')).version;
console.log(`[patch-notificacoes] expo-notifications ${versao} em ${pacote}`);

if (temPatch()) {
  console.log('[patch-notificacoes] Patch ja aplicado.');
  process.exit(0);
}
if (!existsSync(arquivoDoPatch)) {
  console.error(`[patch-notificacoes] Nao achei ${arquivoDoPatch}`);
  process.exit(1);
}
execFileSync('patch', ['-p1', '--forward', '-d', pacote, '-i', arquivoDoPatch], {
  stdio: 'inherit',
});
if (!temPatch()) {
  console.error('[patch-notificacoes] O patch nao entrou no arquivo.');
  process.exit(1);
}
console.log('[patch-notificacoes] Patch aplicado agora.');
