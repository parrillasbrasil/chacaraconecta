# Empacotamento Android (Capacitor) & Validação iOS / PWA — Chácara Conecta (Ciclos C12 & C20)

**Desenvolvido por MODTRAX | Versão 0.6.0 | App ID:** `br.com.modtrax.chacaraconecta`

---

## 1. Requisitos de PWA & Performance Mobile (Android Chrome & iOS Safari)

- **Web App Manifest (`vite-plugin-pwa`)**: `id: "/"`, `lang: "pt-BR"`, `start_url: "/"`, `scope: "/"`, `display: "standalone"`, `short_name: "Chácara"` (≤ 12 caracteres), `theme_color: "#143D30"`, `background_color: "#F5F2E9"`, `categories: ["lifestyle", "social", "entertainment"]`.
- **App Shortcuts na Tela Inicial (C20)**: atalhos rápidos ao segurar o ícone do app instalado para **Chácara Pass** (`/?tab=pass`), **Guia Comercial** (`/?tab=guide`), **Mural de Memórias** (`/?tab=memories`) e **Patrocinadores** (`/?tab=sponsors`).
- **Ícones obrigatórios em `/public/`**:
  - `pwa-192x192.png` (`purpose: "any"`)
  - `pwa-512x512.png` (`purpose: "any"`)
  - `pwa-maskable-512x512.png` (`purpose: "maskable"` com margem de segurança)
  - `apple-touch-icon.png` (180×180 PNG para iOS Safari)
  - `icon.svg` (favicon vetorial)
- **Performance & Code Splitting (C20)**:
  - Carregamento sob demanda (`React.lazy` + `Suspense`) por ambiente (`/`, `/admin`, `/parceiros`, `/super-admin`, `/checkin`) com `AppShellSkeleton`.
  - Divisão de bundles de fornecedores (`vendor-react`, `vendor-firebase`, `vendor-ui`, `vendor-qr`) e `Cache-Control` otimizado no servidor (`immutable` para `/assets/*`, `no-cache` para `sw.js`, `manifest.webmanifest` e `index.html`).
  - `ResilientImage` com `loading="lazy"` e `decoding="async"` por padrão (`priority` na imagem Hero para melhor LCP) e Workbox `runtimeCaching` para imagens locais e remotas.
- **Instalação e Atualização Ativa In-App**:
  - `PWAInstallButton` no topo e `MobileDistributionCard` na aba *Perfil* (mostrando modo de acesso, status de conexão, botão de instalação e verificação manual de atualização).
  - `PWAUpdatePrompt` notifica automaticamente quando uma nova versão do Service Worker está pronta com ação *"Atualizar agora"*.
- **Indicador Offline**: `OfflineBanner` global avisa quando a conexão cai e reforça que check-ins do Chácara Pass, votos em enquetes e inscrições em sorteios são validados exclusivamente online pelo servidor.
- **Leitura de QR Code pela Câmera**:
  - Leitor nativo in-app (`BarcodeDetector` + fallback `jsQR`) com tratamento explícito de permissão negada e fallback para link manual.
  - Leitura pela câmera nativa do celular direciona para `/checkin?t={tenantId}&e={eventId}&k={token}&v={version}` preservando o contexto caso o morador precise autenticar antes.

---

## 2. Empacotamento Android Nativo (Capacitor)

O arquivo `capacitor.config.json` já está configurado com `appId: "br.com.modtrax.chacaraconecta"`, `webDir: "dist"` e `androidScheme: "https"`.

### Passo a passo para gerar APK / AAB (Android Studio)

```bash
# 1. Gerar o build de produção web
npm ci
npm run build

# 2. Instalar CLI e plataforma Android do Capacitor (no ambiente de build mobile)
npm install @capacitor/core @capacitor/android
npm install -D @capacitor/cli

# 3. Adicionar ou sincronizar o projeto Android com a pasta dist/
npx cap add android   # apenas na primeira execução
npx cap sync android

# 4. Abrir no Android Studio para assinar APK ou Android App Bundle (AAB)
npx cap open android
```

### Permissões recomendadas no `AndroidManifest.xml`
- `android.permission.INTERNET`
- `android.permission.CAMERA` (para leitura de QR Code no Chácara Pass)
- `android.permission.POST_NOTIFICATIONS` (Android 13+ para comunicados push)
- Intent Filter `APP_LINKS` apontando para `https://<dominio-producao>/checkin` para abertura direta do app ao ler o QR Code no local do evento.

---

## 3. Checklist de Validação iOS Safari (iPhone / iPad)

1. Abrir a URL HTTPS de produção no Safari.
2. Tocar em **Compartilhar → Adicionar à Tela de Início** e confirmar o ícone PNG e o nome **Chácara**.
3. Abrir pela Tela de Início e validar abertura em tela cheia (`standalone`), barra de status `#143D30` e `viewport-fit=cover`.
4. Testar leitura do QR Code tanto pela câmera nativa do iOS quanto pelo scanner interno do Chácara Pass.
5. Testar desconexão de rede (Modo Avião): o app deve abrir via Service Worker exibindo o aviso `OfflineBanner` e bloquear check-ins até a reconexão.
