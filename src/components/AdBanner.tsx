import { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { AD_PLACEMENTS, type AdPlacement } from '../config';
import { pickAdUnit, type AdContext } from '../utils/adTargeting';
import {
  createContainerId,
  isAdfoxReady,
  isAdsEnabled,
  renderAdfoxBlock,
  whenAdfoxReady,
} from '../utils/adfox';
import '../styles/AdBanner.css';

interface AdBannerProps {
  /**
   * Рекламное место из `AD_PLACEMENTS` либо несколько мест сразу —
   * тогда компонент отрисует несколько блоков подряд.
   */
  placement: AdPlacement | AdPlacement[];
  /** Контекст для таргетинга: ключевые слова, здание дня, группа. */
  context?: AdContext;
  className?: string;
}

/** Сколько ждём загрузчик, прежде чем предупредить о блокировке. */
const LOADER_WATCHDOG_MS = 5000;

let warnedAboutBlockedLoader = false;

const toPlacementList = (placement: AdPlacement | AdPlacement[]): AdPlacement[] => {
  const list = Array.isArray(placement) ? placement : [placement];
  return Array.from(new Set(list));
};

/** Пока в контейнере нет рекламы — разворачивать нечего. */
const hasAdContent = (host: HTMLElement): boolean =>
  Boolean(host.querySelector('a, iframe, img'));

/** Слот плавно сворачивается в 0px. */
const collapseSlot = (slot: HTMLElement): void => {
  slot.style.maxHeight = '0px';
  slot.style.opacity = '0';
  delete slot.dataset.ready;
};

export const AdBanner = ({ placement, context, className }: AdBannerProps) => {
  const slotsRef = useRef<Record<string, HTMLDivElement | null>>({});
  const [dismissed, setDismissed] = useState<Record<string, boolean>>({});

  const placementList = useMemo(() => toPlacementList(placement), [placement]);

  // Стабильный ключ: массив-литерал в пропсе не должен вызывать перерисовку блоков.
  const placementsKey = placementList.join('|');

  /** Выбранное объявление для каждого места (по контексту). */
  const picks = useMemo(() => {
    const map: Partial<Record<AdPlacement, string>> = {};
    for (const name of placementList) {
      const unit = pickAdUnit(AD_PLACEMENTS[name], context ?? {});
      if (unit) map[name] = unit.name;
    }
    return map;
  }, [placementList, context]);

  const picksKey = placementList
    .map((name) => `${name}:${picks[name] ?? '-'}`)
    .join('|');

  useEffect(() => {
    // Реклама выключена на этом хосте (см. index.html).
    if (!isAdsEnabled()) return;

    const placements = placementsKey
      ? (placementsKey.split('|') as AdPlacement[])
      : [];
    const disconnectObservers: Array<() => void> = [];
    let hasPicked = false;

    for (const name of placements) {
      const slot = slotsRef.current[name];
      if (!slot) continue;

      const frame = slot.querySelector<HTMLDivElement>('.ad-banner__frame');
      if (!frame) continue;

      const units = AD_PLACEMENTS[name] ?? [];
      const pickedName = picks[name];
      const isDismissed = Boolean(
        pickedName && dismissed[`${name}:${pickedName}`]
      );

      for (const unit of units) {
        const isPicked = unit.name === pickedName;

        // Контейнеры не удаляем: при StrictMode/смене таргета SDK может ещё
        // инициализировать блок и падает с CONTAINER_NOT_FOUND.
        // Невыбранные объявления просто прячем.
        let host = frame.querySelector<HTMLDivElement>(
          `:scope > [data-ad-unit="${unit.name}"]`
        );

        if (isPicked && !host) {
          const created = document.createElement('div');
          created.className = 'ad-banner__host';
          created.dataset.adUnit = unit.name;
          created.id = createContainerId(name);
          frame.appendChild(created);
          host = created;

          const containerId = created.id;

          whenAdfoxReady(() => {
            // Колбэк мог выполниться после размонтирования компонента.
            if (!created.isConnected) return;

            const markUnavailable = () => {
              created.dataset.adfoxRendered = 'false';
            };
            renderAdfoxBlock(unit, containerId, {
              onRender: () => {
                created.dataset.adfoxRendered = 'true';
              },
              onStub: markUnavailable,
              onError: markUnavailable,
            });
          });
        }

        if (host) host.hidden = !isPicked;
      }

      if (!pickedName) {
        collapseSlot(slot);
        continue;
      }

      const pickedHost = frame.querySelector<HTMLDivElement>(
        `[data-ad-unit="${pickedName}"]`
      );

      if (!pickedHost || isDismissed) {
        collapseSlot(slot);
        continue;
      }

      hasPicked = true;
      let animationFrame = 0;
      const update = (): void => {
        animationFrame = 0;
        const { adfoxRendered } = pickedHost.dataset;
        const hasCreative =
          adfoxRendered !== 'false' &&
          (adfoxRendered === 'true' || hasAdContent(pickedHost));
        if (!hasCreative) {
          collapseSlot(slot);
          return;
        }

        const bounds = pickedHost.getBoundingClientRect();
        if (bounds.height <= 0) return;

        // Измеряем внешний прямоугольник iframe, включая его положение
        // внутри хоста. Высота хоста нужна SDK как доступный максимум.
        let creativeHeight = 0;
        let oversized = false;
        for (const element of creativeElements) {
          const rect = element.getBoundingClientRect();
          if (rect.width <= 0 || rect.height <= 0) continue;

          creativeHeight = Math.max(creativeHeight, rect.bottom - bounds.top);
          oversized ||= rect.left < bounds.left - 0.5 ||
            rect.top < bounds.top - 0.5 ||
            rect.right > bounds.right + 0.5 ||
            rect.bottom > bounds.bottom + 0.5;
        }

        pickedHost.toggleAttribute('data-oversized', oversized);
        if (oversized || creativeHeight <= 0) {
          collapseSlot(slot);
          return;
        }

        slot.dataset.ready = 'true';
        slot.style.maxHeight = `${Math.min(creativeHeight, bounds.height)}px`;
        slot.style.opacity = '1';
      };

      const scheduleUpdate = (): void => {
        if (!animationFrame) animationFrame = requestAnimationFrame(update);
      };

      const resize = new ResizeObserver(scheduleUpdate);
      const creativeElements: Element[] = [];
      const observeSizes = (): void => {
        resize.disconnect();
        resize.observe(pickedHost);
        creativeElements.length = 0;

        // Обёртка SDK может занимать все 5:1 при более низком iframe.
        // Соседние элементы учитываем, поскольку в них может быть маркировка.
        const observeChildren = (parent: Element): void => {
          for (const child of parent.children) {
            resize.observe(child, { box: 'border-box' });
            if (child.querySelector('iframe')) {
              observeChildren(child);
            } else {
              creativeElements.push(child);
            }
          }
        };

        observeChildren(pickedHost);
        scheduleUpdate();
      };

      const mutation = new MutationObserver((records) => {
        if (records.some((record) => record.type === 'childList')) {
          observeSizes();
        } else {
          scheduleUpdate();
        }
      });
      mutation.observe(pickedHost, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['data-adfox-rendered', 'style', 'class', 'width', 'height'],
      });
      pickedHost.addEventListener('load', scheduleUpdate, true);
      observeSizes();

      disconnectObservers.push(() => {
        mutation.disconnect();
        resize.disconnect();
        pickedHost.removeEventListener('load', scheduleUpdate, true);
        cancelAnimationFrame(animationFrame);
      });
    }

    // Диагностика: context.js так и не загрузился — обычно это блокировщик
    // рекламы (в консоли будет ERR_BLOCKED_BY_CLIENT) или сетевой фильтр.
    const watchdog = hasPicked
      ? window.setTimeout(() => {
          if (isAdfoxReady() || warnedAboutBlockedLoader) return;
          warnedAboutBlockedLoader = true;
          if (import.meta.env.DEV) {
            console.warn(
              '[AdFox] context.js не загрузился. Вероятно, реклама ' +
                'заблокирована расширением браузера или DNS-фильтром ' +
                '(ERR_BLOCKED_BY_CLIENT).'
            );
          }
        }, LOADER_WATCHDOG_MS)
      : undefined;

    return () => {
      disconnectObservers.forEach((disconnect) => disconnect());
      if (watchdog !== undefined) window.clearTimeout(watchdog);
    };
  }, [placementsKey, picksKey, dismissed, picks]);

  if (placementList.length === 0) return null;

  const handleDismiss = (name: AdPlacement, unitName: string | undefined): void => {
    if (!unitName) return;
    setDismissed((prev) => ({ ...prev, [`${name}:${unitName}`]: true }));
  };

  return (
    <div className={className ? `ad-banner ${className}` : 'ad-banner'}>
      {placementList.map((name) => {
        const unitName = picks[name];
        const key = `${name}:${unitName ?? '-'}`;
        return (
          <div
            key={name}
            className="ad-banner__slot"
            data-ad-placement={name}
            ref={(el) => {
              slotsRef.current[name] = el;
            }}
          >
            <div className="ad-banner__frame" />
            {unitName && !dismissed[key] && (
              <button
                type="button"
                className="ad-banner__close"
                aria-label="Скрыть объявление"
                onClick={() => handleDismiss(name, unitName)}
              >
                <X size={14} strokeWidth={2.2} />
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
};
