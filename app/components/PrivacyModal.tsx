"use client";

import React, { useRef } from "react";
import { X, ShieldCheck } from "lucide-react";
import { useDialog } from "@/hooks/useDialog";

interface PrivacyModalProps {
  isOpen: boolean;
  onClose: () => void;
  lang?: "tr" | "en";
  onLangChange?: (lang: "tr" | "en") => void;
}

const CONTACT_EMAIL = "backstory@malionurlucan.com";

export default function PrivacyModal({
  isOpen,
  onClose,
  lang = "tr",
  onLangChange,
}: PrivacyModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialog({
    isOpen,
    onClose,
    containerRef: dialogRef,
  });

  if (!isOpen) return null;

  const isEn = lang === "en";

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="motion-backdrop fixed inset-0 bg-slate-950/50 dark:bg-black/80 backdrop-blur-md z-50 flex items-center justify-center p-4"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="privacy-modal-title"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="motion-modal bg-card border border-border p-6 rounded-3xl max-w-md w-full space-y-4 text-left shadow-2xl relative outline-none"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-accent-text min-w-0">
            <ShieldCheck className="w-5 h-5 flex-shrink-0" />
            <h3
              id="privacy-modal-title"
              className="text-base font-bold text-foreground truncate"
            >
              {isEn ? "Privacy and data notice" : "Gizlilik ve KVKK bildirimi"}
            </h3>
          </div>

          <div className="flex items-center gap-1.5 flex-shrink-0">
            {onLangChange && (
              <div className="flex items-center bg-background border border-border rounded-lg p-0.5 text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => onLangChange("tr")}
                  aria-pressed={!isEn}
                  className={`px-2 py-0.5 rounded-md transition-colors cursor-pointer ${
                    !isEn
                      ? "bg-muted text-accent-text font-bold"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  TR
                </button>
                <button
                  type="button"
                  onClick={() => onLangChange("en")}
                  aria-pressed={isEn}
                  className={`px-2 py-0.5 rounded-md transition-colors cursor-pointer ${
                    isEn
                      ? "bg-muted text-accent-text font-bold"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  EN
                </button>
              </div>
            )}

            <button
              onClick={onClose}
              aria-label={isEn ? "Close" : "Kapat"}
              className="text-muted-foreground hover:text-foreground p-1 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {isEn ? (
          <div className="text-xs text-muted-foreground leading-relaxed space-y-3 max-h-[60vh] overflow-y-auto pr-1">
            <div className="space-y-1">
              <h4 className="font-bold text-foreground">
                Local mode without an account
              </h4>
              <p>
                Your watch history, ratings, and watchlist stay in your
                browser&apos;s IndexedDB and are never stored on the server.
                When you browse or view your library, the app sends TMDB IDs of
                your titles through our server (<code>/api/tmdb</code>) to fetch
                details, translations, watch providers, and local
                recommendations, without saving your library. Clearing browser
                data deletes your local records. You can export and import JSON
                backups in Settings. AI recommendations stay off in local mode.
              </p>
            </div>

            <div className="space-y-1">
              <h4 className="font-bold text-foreground">
                Account mode with cloud sync
              </h4>
              <p>
                When you sign in, Supabase stores your email address and library
                records in PostgreSQL with Row Level Security so your data syncs
                across devices. Your browser also keeps a local cache in
                localStorage for faster startup and clears it when you sign out.
                You can export a JSON copy of your library from Settings at any
                time.
              </p>
            </div>

            <div className="space-y-1.5">
              <h4 className="font-bold text-foreground">
                Third-party services and data flow
              </h4>
              <ul className="list-disc pl-4 space-y-1.5">
                <li>
                  In both modes, the server proxies search and metadata requests
                  to <code>api.themoviedb.org</code>, so TMDB sees the server
                  rather than your IP address. Your browser loads posters
                  directly from <code>image.tmdb.org</code>, where TMDB may see
                  your IP address. Display-time translations cache per language
                  in localStorage with an expiry and size limit, and clear when
                  you sign out or switch accounts.
                </li>
                <li>
                  Supabase handles authentication and cloud storage only in
                  account mode. Local mode sends no library data to Supabase.
                </li>
                <li>
                  Groq runs only in account mode when you click to generate AI
                  recommendations. Groq receives only up to 15 favorite titles
                  rated 8 or higher and up to 15 watchlist titles. No TMDB IDs,
                  email, or user ID go to Groq. Your logged TMDB IDs go only to
                  our server (<code>/api/ai-recommend</code>) to filter out
                  titles already in your library. Results cache in
                  sessionStorage until you sign out, switch accounts, or close
                  the tab.
                </li>
                <li>
                  When configured on the server, Upstash Redis stores rate-limit
                  counters by user ID or IP address for up to 24 hours and
                  caches TMDB API responses for 24 hours.
                </li>
                <li>
                  Your browser connects to <code>youtube-nocookie.com</code>{" "}
                  only when you open a trailer.
                </li>
                <li>
                  JustWatch opens in a new tab only when you click the streaming
                  link in the detail panel.
                </li>
                <li>
                  When hosted on Vercel, Vercel Analytics, Speed Insights, and
                  standard server access logs may process request metadata,
                  including your IP address.
                </li>
              </ul>
            </div>

            <p>
              Backstory never sells your data and never uses it for ads or
              marketing.
            </p>

            <div className="space-y-1 pt-1 border-t border-border/60">
              <h4 className="font-bold text-foreground">Contact</h4>
              <p>
                Email{" "}
                <a
                  href={`mailto:${CONTACT_EMAIL}`}
                  className="font-mono text-accent-text hover:underline"
                >
                  {CONTACT_EMAIL}
                </a>{" "}
                to ask about your data or request permanent account deletion.
              </p>
            </div>
          </div>
        ) : (
          <div className="text-xs text-muted-foreground leading-relaxed space-y-3 max-h-[60vh] overflow-y-auto pr-1">
            <div className="space-y-1">
              <h4 className="font-bold text-foreground">
                Yerel modda hesap olmadan kullanım
              </h4>
              <p>
                İzleme geçmişin, puanların ve izleme listen tarayıcındaki
                IndexedDB deposunda tutulur ve sunucuda saklanmaz. Uygulamayı
                kullanırken detay, çeviri, yayın platformu ve yerel öneri
                bilgilerini almak için kayıtlı yapımlarının TMDB kimlikleri
                sunucumuz (<code>/api/tmdb</code>) üzerinden TMDB&apos;ye
                iletilir, ancak kütüphanen sunucuda tutulmaz. Tarayıcı
                verilerini temizlediğinde yerel kayıtların silinir.
                Ayarlar&apos;dan istediğin zaman JSON yedeği indirip geri
                yükleyebilirsin. Yerel modda yapay zekâ önerileri kapalıdır.
              </p>
            </div>

            <div className="space-y-1">
              <h4 className="font-bold text-foreground">
                Hesap modunda bulut senkronizasyonu
              </h4>
              <p>
                Hesabınla giriş yaptığında e-posta adresin ve kütüphane
                kayıtların cihazlar arası eşitleme için Supabase PostgreSQL
                üzerinde satır düzeyinde güvenlikle saklanır. Tarayıcın hızlı
                açılış için localStorage içinde yerel bir önbellek tutar ve
                çıkış yaptığında bu önbelleği siler. Ayarlar&apos;dan istediğin
                zaman kütüphanenin JSON yedeğini indirebilirsin.
              </p>
            </div>

            <div className="space-y-1.5">
              <h4 className="font-bold text-foreground">
                Üçüncü taraf servisler ve veri akışı
              </h4>
              <ul className="list-disc pl-4 space-y-1.5">
                <li>
                  Her iki modda arama ve detay istekleri sunucumuz üzerinden{" "}
                  <code>api.themoviedb.org</code> adresine iletilir. TMDB bu
                  isteklerde senin IP adresini değil sunucuyu görür. Afişler
                  tarayıcından doğrudan <code>image.tmdb.org</code> üzerinden
                  yüklenir, bu esnada TMDB IP adresini görebilir. Gösterim
                  anındaki dil çevirileri dil bazında süre ve boyut sınırı ile
                  localStorage içinde önbelleklenir; çıkış yaptığında veya hesap
                  değiştirdiğinde temizlenir.
                </li>
                <li>
                  Supabase yalnızca hesap modunda giriş ve kütüphane depolama
                  için çalışır. Yerel modda Supabase&apos;e kütüphane verisi
                  gitmez.
                </li>
                <li>
                  Groq yalnızca hesap modunda yapay zekâ önerilerini
                  çalıştırdığında devreye girer. Groq&apos;a yalnızca 8 ve üzeri
                  puan verdiğin en fazla 15 favori başlığı ile izleme listendeki
                  en fazla 15 başlık gönderilir. TMDB kimlikleri, e-posta
                  adresin ve kullanıcı kimliğin Groq&apos;a gitmez. Kütüphanende
                  kayıtlı yapımların TMDB kimlikleri yalnızca bu yapımları
                  sonuçlardan elemek için sunucumuza (
                  <code>/api/ai-recommend</code>) iletilir. Öneri sonuçları
                  çıkış yapana, hesap değiştirene veya sekmeyi kapatana kadar
                  sessionStorage içinde tutulur.
                </li>
                <li>
                  Sunucuda tanımlıysa Upstash Redis hız sınırlandırma
                  sayaçlarını kullanıcı kimliği veya IP bazlı olarak en fazla 24
                  saat tutar ve TMDB yanıtlarını 24 saat önbellekler.
                </li>
                <li>
                  Tarayıcın yalnızca bir fragmanı açtığında{" "}
                  <code>youtube-nocookie.com</code> ile bağlantı kurar.
                </li>
                <li>
                  JustWatch yalnızca detay panelindeki yayın bağlantısına
                  tıkladığında yeni sekmede açılır.
                </li>
                <li>
                  Uygulama Vercel üzerinde barındırılıyorsa Vercel Analytics,
                  Speed Insights ve sunucu erişim günlükleri IP adresin dâhil
                  istek bilgilerini işleyebilir.
                </li>
              </ul>
            </div>

            <p>
              Backstory verilerini hiçbir üçüncü tarafa satmaz, reklam veya
              pazarlama için kullanmaz.
            </p>

            <div className="space-y-1 pt-1 border-t border-border/60">
              <h4 className="font-bold text-foreground">İletişim</h4>
              <p>
                Verilerin hakkında bilgi almak veya hesabının kalıcı olarak
                silinmesini istemek için{" "}
                <a
                  href={`mailto:${CONTACT_EMAIL}`}
                  className="font-mono text-accent-text hover:underline"
                >
                  {CONTACT_EMAIL}
                </a>{" "}
                adresine yazabilirsin.
              </p>
            </div>
          </div>
        )}

        <button
          onClick={onClose}
          className="w-full bg-accent text-accent-foreground text-xs font-bold py-2.5 rounded-xl transition-all mt-2 cursor-pointer"
        >
          {isEn ? "Close" : "Kapat"}
        </button>
      </div>
    </div>
  );
}
