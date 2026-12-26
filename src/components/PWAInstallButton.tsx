import { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="flex h-10 items-center gap-1.5 rounded-xl bg-cobalt px-3.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-cobalt-dark whitespace-nowrap shrink-0"
      >
        <Download className="h-4 w-4 shrink-0" />
        <span className="hidden sm:inline">Instalar app</span>
        <span className="sm:hidden">Instalar</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="flex h-10 items-center gap-1.5 rounded-xl border border-hairline bg-paper px-3.5 text-sm font-semibold text-cobalt transition-colors hover:bg-blue-50 whitespace-nowrap shrink-0"
        >
          <Download className="h-4 w-4 shrink-0" />
          <span className="hidden sm:inline">Instalar app</span>
          <span className="sm:hidden">Instalar</span>
        </button>

        {showIOSGuide && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="ios-install-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4 backdrop-blur-xs"
            onClick={() => setShowIOSGuide(false)}
          >
            <div
              className="w-full max-w-sm rounded-3xl border border-hairline bg-sheet p-6 shadow-xl animate-sheet-enter"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <h2 id="ios-install-title" className="font-display text-xl font-bold text-ink">
                  Instalar no iPhone / iPad
                </h2>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Fechar"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-graphite hover:bg-paper hover:text-ink"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <ol className="mt-4 space-y-2.5 text-sm leading-relaxed text-graphite">
                <li className="flex items-start gap-2.5">
                  <span className="mt-0.5 font-mono text-xs font-bold text-cobalt">01</span>
                  <span>
                    Toque no botão <strong className="text-ink">Compartilhar</strong>{' '}
                    <Share className="inline h-3.5 w-3.5 text-cobalt align-text-bottom" /> na
                    barra do Safari.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="mt-0.5 font-mono text-xs font-bold text-cobalt">02</span>
                  <span>
                    Role para baixo e escolha{' '}
                    <strong className="text-ink">Adicionar à Tela de Início</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="mt-0.5 font-mono text-xs font-bold text-cobalt">03</span>
                  <span>
                    Confirme em <strong className="text-ink">Adicionar</strong> e o Adedanha Mania
                    aparecerá como um aplicativo.
                  </span>
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-6 flex min-h-[44px] w-full items-center justify-center rounded-xl bg-cobalt text-sm font-bold text-white hover:bg-cobalt-dark"
              >
                Entendi
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
