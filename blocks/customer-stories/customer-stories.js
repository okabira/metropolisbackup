import { loadFragment } from '../fragment/fragment.js';
import { buildStoryCarousel } from '../../scripts/s-and-p-global/s-and-p-carousel.js';

function applyProductCardsVariant(root, variant) {
  if (!root) return;
  const variantClass = variant || 'product-cards-compact';
  root.querySelectorAll('.product-cards').forEach((productCards) => {
    productCards.classList.remove('product-cards-compact', 'product-cards-vertically-stacked');
    if (variantClass) productCards.classList.add(variantClass);
  });
}

/**
 * Get a field element from a child-item row by prop name or cell index.
 * UE authoring renders fields with data-aue-prop (most types) or
 * data-richtext-prop (richtext fields). The prop attribute may also appear
 * on a deeply nested element (e.g. data-aue-prop="image" on the <img> tag),
 * so we always walk up to the direct child of the row.
 * Publish mode uses cell order as a fallback.
 */
function getField(row, propName, cellIndex) {
  const el = row.querySelector(`[data-aue-prop="${propName}"]`)
    || row.querySelector(`[data-richtext-prop="${propName}"]`);
  if (el) {
    // Walk up to the direct child of row so callers get the wrapper div
    let target = el;
    while (target.parentElement && target.parentElement !== row) {
      target = target.parentElement;
    }
    return target;
  }
  // Only use index fallback in publish mode (no UE attributes present).
  // In UE mode, missing fields shift indices so index lookup is unreliable.
  const isUEMode = row.querySelector('[data-aue-prop], [data-richtext-prop]');
  if (!isUEMode) {
    return row.children[cellIndex] || null;
  }
  return null;
}

/**
 * Locate the product-fragment cell inside a child-item row.
 * aem-content fields do not emit a data-aue-prop wrapper in UE, so we
 * look for the last child that contains an anchor pointing to a content path.
 */
function getFragmentCell(row) {
  // Try explicit prop first (future-proof)
  const propEl = row.querySelector('[data-aue-prop="productFragment"]');
  if (propEl) {
    let target = propEl;
    while (target.parentElement && target.parentElement !== row) {
      target = target.parentElement;
    }
    return target;
  }
  // Scan children from the end — fragment anchor contains "/fragments/" or "/content/"
  const children = [...row.children];
  for (let i = children.length - 1; i >= 0; i -= 1) {
    const a = children[i].querySelector('a');
    if (a) {
      const href = a.getAttribute('href') || '';
      if (href.includes('/fragments/') || href.includes('/content/')) {
        return children[i];
      }
    }
  }
  // Last resort: fixed index
  return row.children[5] || null;
}

/**
 * Build a structured slide DOM from a customer-story child item row.
 *
 * Child-item model field order:
 *   [0] quote (richtext)
 *   [1] authorName (text)
 *   [2] designation (text)
 *   [3] image (reference)
 *   [4] productLabel (text)
 *   [5] productFragment (aem-content)
 */
function buildSlide(row) {
  const slide = document.createElement('div');
  slide.classList.add('customer-stories-carousel-slide');

  // Preserve UE attributes for authoring support
  [...row.attributes].forEach((attr) => {
    if (attr.name.startsWith('data-aue-')) {
      slide.setAttribute(attr.name, attr.value);
    }
  });

  /* ---- Testimonial wrapper (quote + author) ---- */
  const storyWrapper = document.createElement('div');
  storyWrapper.classList.add('customer-stories-wrapper');

  const storyInner = document.createElement('div');
  storyInner.classList.add('customer-stories');

  // Quote
  const quoteCell = getField(row, 'quote', 0);
  const quoteEl = document.createElement('div');
  quoteEl.classList.add('customer-stories-quote');
  if (quoteCell) {
    // Preserve richtext HTML (may contain <p>, <strong>, etc.)
    [...quoteCell.childNodes].forEach((node) => quoteEl.append(node.cloneNode(true)));
  }
  storyInner.append(quoteEl);

  // Author inline container (image + name + designation)
  const authorInline = document.createElement('div');
  authorInline.classList.add('customer-stories-author-inline');

  // Author image
  const imageCell = getField(row, 'image', 3);
  const authorImage = document.createElement('div');
  authorImage.classList.add('customer-stories-author-image');
  if (imageCell) {
    // imageCell may be the wrapper <div> or the <img> itself (UE puts prop on <img>)
    const picture = imageCell.tagName === 'PICTURE' ? imageCell
      : imageCell.querySelector('picture') || imageCell.closest?.('picture');
    const img = imageCell.tagName === 'IMG' ? imageCell
      : imageCell.querySelector('img');
    if (picture) {
      authorImage.append(picture.cloneNode(true));
    } else if (img) {
      authorImage.append(img.cloneNode(true));
    }
    const imgEl = authorImage.querySelector('img');
    if (imgEl) imgEl.setAttribute('loading', 'eager');
  }

  // Author info (name + designation)
  const authorInfo = document.createElement('div');
  authorInfo.classList.add('customer-stories-author-inline-info');

  const nameCell = getField(row, 'authorName', 1);
  const authorName = document.createElement('div');
  authorName.classList.add('customer-stories-author-name');
  if (nameCell) {
    const p = document.createElement('p');
    p.textContent = nameCell.textContent.trim();
    authorName.append(p);
  }

  const designationCell = getField(row, 'designation', 2);
  const authorDesignation = document.createElement('div');
  authorDesignation.classList.add('customer-stories-author-designation');
  if (designationCell) {
    const p = document.createElement('p');
    p.textContent = designationCell.textContent.trim();
    authorDesignation.append(p);
  }

  authorInfo.append(authorName, authorDesignation);
  authorInline.append(authorImage, authorInfo);
  storyInner.append(authorInline);
  storyWrapper.append(storyInner);
  slide.append(storyWrapper);

  /* ---- Extract product label and fragment reference ---- */
  const productLabelCell = getField(row, 'productLabel', 4);
  const productLabel = productLabelCell?.textContent?.trim() || '';

  const fragmentCell = getFragmentCell(row);
  const fragmentLink = fragmentCell?.querySelector('a');
  let fragmentRef = fragmentLink?.getAttribute('href') || fragmentCell?.textContent?.trim() || '';
  // Normalise: loadFragment appends .plain.html, so strip any trailing .html
  if (fragmentRef.endsWith('.html')) {
    fragmentRef = fragmentRef.slice(0, -5);
  }

  return { slide, productLabel, fragmentRef };
}

/**
 * Load a product fragment and append its content into the slide's product-cards wrapper.
 */
async function loadProductSection(slide, productLabel, fragmentRef) {
  const pcWrapper = document.createElement('div');
  pcWrapper.classList.add('product-cards-wrapper');

  // Product section label (e.g. "Products we use")
  if (productLabel) {
    const labelDiv = document.createElement('div');
    labelDiv.classList.add('product-cards-label');
    const p = document.createElement('p');
    p.textContent = productLabel;
    labelDiv.append(p);
    pcWrapper.append(labelDiv);
  }

  if (fragmentRef && fragmentRef.startsWith('/')) {
    try {
      const fragment = await loadFragment(fragmentRef);
      if (fragment) {
        [...fragment.querySelectorAll(':scope .section')].forEach((section) => {
          [...section.children].forEach((wrapper) => pcWrapper.append(wrapper));
        });
      }
    } catch {
      // Fragment load failed — show a visible placeholder
      const placeholder = document.createElement('div');
      placeholder.className = 'customer-stories-fragment-placeholder';
      placeholder.textContent = fragmentRef.split('/').pop();
      pcWrapper.append(placeholder);
    }
  }

  // Strip product-cards carousel — cards should stack vertically inside customer stories
  pcWrapper.querySelectorAll('.product-cards').forEach((pc) => {
    pc.classList.remove('carousel', 'carousel-mobile', 'carousel-infinite', 'carousel-initialized');
    pc.removeAttribute('role');
    pc.removeAttribute('aria-roledescription');
    pc.removeAttribute('aria-label');
    pc.querySelectorAll('.carousel-footer, .carousel-nav, .carousel-bottom-nav, .carousel-dots').forEach((el) => el.remove());
    const inner = pc.querySelector('.carousel-track-inner') || pc.querySelector('.carousel-inner');
    const track = pc.querySelector('.carousel-track');
    if (inner) {
      [...inner.children].forEach((child) => {
        child.removeAttribute('aria-hidden');
        pc.append(child);
      });
    }
    if (track) track.remove();
  });

  // Only append if we have label or loaded content
  if (pcWrapper.children.length > 0) {
    slide.append(pcWrapper);
  }
}

export default async function decorate(block) {
  const productCardsVariant = block.dataset.productCardsVariant?.trim();
  const rows = [...block.children];

  // Build structured slides from each customer-story child item
  const slideData = rows
    .filter((row) => row.children.length >= 3) // Skip empty/invalid rows
    .map((row) => buildSlide(row));

  // Load product fragments in parallel
  await Promise.all(
    slideData.map((data) => loadProductSection(
      data.slide,
      data.productLabel,
      data.fragmentRef,
    )),
  );

  // Replace block content with the decorated slides
  const slides = slideData.map(({ slide }) => slide);
  block.replaceChildren(...slides);

  applyProductCardsVariant(block, productCardsVariant);

  // Force product-cards to single-column layout inside customer stories
  block.querySelectorAll('.product-cards').forEach((pc) => {
    pc.classList.remove(
      'col-md-2',
      'col-md-3',
      'col-lg-2',
      'col-lg-3',
      'col-lg-4',
      'col-xl-1',
      'col-xl-2',
      'col-xl-3',
      'col-xl-4',
    );
    pc.classList.add('col-md-2', 'col-lg-1', 'col-xl-1');
  });

  // Build carousel navigation when 2+ slides are present
  if (slides.length >= 2) {
    const nav = buildStoryCarousel(block, slides);
    const section = block.closest('.section');

    if (section?.classList.contains('bg-dark')) {
      nav.querySelectorAll('.carousel-btn').forEach((btn) => btn.classList.add('inverted'));
    }

    if (section) {
      const headerArea = section.querySelector(':scope > .section-title-wrapper')
        || section.querySelector(':scope > .default-content-wrapper');
      if (headerArea) {
        headerArea.classList.add('carousel-header');
        headerArea.append(nav);
      }
    }

    // Mobile dot pagination (hidden on desktop, visible on mobile)
    const dots = document.createElement('div');
    dots.className = 'cs-carousel-dots';
    dots.setAttribute('role', 'tablist');
    dots.setAttribute('aria-label', 'Slide indicators');
    slides.forEach((_, idx) => {
      const dot = document.createElement('button');
      dot.type = 'button';
      dot.className = `cs-carousel-dot${idx === 0 ? ' active' : ''}`;
      dot.dataset.slide = idx;
      dot.setAttribute('role', 'tab');
      dot.setAttribute('aria-label', `Slide ${idx + 1} of ${slides.length}`);
      dot.setAttribute('aria-selected', String(idx === 0));
      dots.append(dot);
    });
    block.append(dots);

    // Helper to update dot active state
    const inner = block.querySelector('.cs-carousel-inner');
    const setActiveDot = (activeIdx) => {
      dots.querySelectorAll('.cs-carousel-dot').forEach((d, i) => {
        d.classList.toggle('active', i === activeIdx);
        d.setAttribute('aria-selected', String(i === activeIdx));
      });
    };

    // Sync dots when arrows or swipe change the slide (observe transform)
    if (inner) {
      const syncDots = () => {
        const match = (inner.style.transform || '').match(/translateX\((-?[\d.]+)px\)/);
        const offset = match ? Math.abs(parseFloat(match[1])) : 0;
        let activeIdx = 0;
        for (let i = slides.length - 1; i >= 0; i -= 1) {
          if (slides[i].offsetLeft <= offset + 10) {
            activeIdx = i;
            break;
          }
        }
        setActiveDot(activeIdx);
      };
      const observer = new MutationObserver(syncDots);
      observer.observe(inner, { attributes: true, attributeFilter: ['style'] });
    }

    // Dot click navigates the carousel
    dots.addEventListener('click', (e) => {
      const dot = e.target.closest('.cs-carousel-dot');
      if (!dot || !inner) return;
      const idx = parseInt(dot.dataset.slide, 10);
      const target = slides[idx];
      if (target) {
        setActiveDot(idx);
        inner.style.transition = 'transform 0.45s ease';
        inner.style.transform = `translateX(-${target.offsetLeft}px)`;
      }
    });
  }
}
