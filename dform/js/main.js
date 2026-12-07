(function ($) {
    "use strict";

    var navigationEntries = window.performance && window.performance.getEntriesByType
        ? window.performance.getEntriesByType("navigation")
        : [];
    var isReload = navigationEntries.length > 0
        ? navigationEntries[0].type === "reload"
        : window.performance && window.performance.navigation && window.performance.navigation.type === 1;
    var currentPage = window.location.pathname.split("/").pop().toLowerCase();
    var isHomePage = !currentPage || currentPage === 'index.html';

    if (isReload && currentPage && currentPage !== "index.html") {
        window.location.replace(new URL("index.html", window.location.href).href);
        return;
    }

    // Spinner
    var spinner = function () {
        setTimeout(function () {
            if ($('#spinner').length > 0) {
                $('#spinner').removeClass('show');
            }
        }, 1);
    };
    spinner();

    $(document).on('click', 'a[href]', function (event) {
        if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
            return;
        }

        if (this.hasAttribute('download') || (this.target && this.target !== '_self')) {
            return;
        }

        var destination = new URL(this.href, window.location.href);
        if (destination.origin !== window.location.origin) {
            return;
        }

        if (destination.pathname === window.location.pathname
            && destination.search === window.location.search) {
            return;
        }

        $('#spinner').addClass('show');
    });
    
    
    // Initiate the wowjs
    new WOW().init();


    // Sticky Navbar
    $(window).scroll(function () {
        if ($(this).scrollTop() > 300) {
            $('.sticky-top').addClass('shadow-sm').css('top', '0px');
        } else {
            $('.sticky-top').removeClass('shadow-sm').css('top', '-100px');
        }
    });

    // Highlight homepage navigation while viewing each section
    var updateIndexNav = function () {
        var navbarHeight = $('.sticky-top').outerHeight() || 0;
        var scrollPosition = $(window).scrollTop() + navbarHeight + 20;
        var sections = [
            { id: 'about', href: 'about.html' },
            { id: 'services', href: 'service.html' },
            { id: 'projects', href: 'project.html' },
            { id: 'appointment', href: 'appointment.html' }
        ];
        var activeHref = 'index.html';

        for (var i = 0; i < sections.length; i++) {
            var $section = $('#' + sections[i].id);
            if ($section.length > 0 && $section.offset().top <= scrollPosition) {
                activeHref = sections[i].href;
            }
        }

        $('.navbar-nav .nav-link, .sticky-top a.btn[href]').removeClass('active');
        $('.navbar-nav .nav-link, .sticky-top a.btn[href]').filter(function () {
            if (this.getAttribute('href') === '#') {
                return false;
            }
            return this.pathname.split('/').pop().toLowerCase() === activeHref;
        }).addClass('active');
    };

    if (isHomePage) {
        $(window).scroll(updateIndexNav);
        $(window).resize(updateIndexNav);
        updateIndexNav();
    }

    var projectCategory = new URLSearchParams(window.location.search).get('projectCategory');
    if (/^(1|3|4|5)$/.test(projectCategory || '')) {
        var $categoryButton = $('.project .nav [data-bs-target="#tab-pane-' + projectCategory + '"]');
        if ($categoryButton.length > 0) {
            $categoryButton.trigger('click');
        }
    }

    // Keep each category's first presentation slide first, then order newer slides first.
    $('#projects .carousel-inner').each(function () {
        var $inner = $(this);
        var slides = $inner.children('.carousel-item').get();
        var firstSlideNumbers = {
            residentialCarousel: 1,
            itParksCarousel: 24,
            educationalCarousel: 34,
            infrastructureCarousel: 43
        };
        var firstSlideNumber = firstSlideNumbers[$inner.parent().attr('id')];

        slides.sort(function (first, second) {
            var firstMatch = $(first).find('img').attr('src').match(/-(\d+)\.[^.]+$/);
            var secondMatch = $(second).find('img').attr('src').match(/-(\d+)\.[^.]+$/);
            var firstNumber = firstMatch ? Number(firstMatch[1]) : 0;
            var secondNumber = secondMatch ? Number(secondMatch[1]) : 0;

            if (firstNumber === firstSlideNumber || secondNumber === firstSlideNumber) {
                return firstNumber === firstSlideNumber ? -1 : 1;
            }

            return secondNumber - firstNumber;
        });

        if ($inner.parent().attr('id') === 'residentialCarousel') {
            var residentialSlide22Index = -1;
            var residentialSlide23Index = -1;
            var residentialSlide5Index = -1;

            for (var j = 0; j < slides.length; j++) {
                var residentialSource = $(slides[j]).find('img').attr('src');
                if (/Residential\/Presentation1-22\.jpg$/.test(residentialSource)) {
                    residentialSlide22Index = j;
                } else if (/Residential\/Presentation1-23\.jpg$/.test(residentialSource)) {
                    residentialSlide23Index = j;
                } else if (/Residential\/Presentation1-5\.jpg$/.test(residentialSource)) {
                    residentialSlide5Index = j;
                }
            }

            if (residentialSlide22Index !== -1
                && residentialSlide23Index !== -1
                && residentialSlide5Index !== -1) {
                var residentialSlide22 = slides[residentialSlide22Index];
                var residentialSlide23 = slides[residentialSlide23Index];
                slides.splice(Math.max(residentialSlide22Index, residentialSlide23Index), 1);
                slides.splice(Math.min(residentialSlide22Index, residentialSlide23Index), 1);

                for (var k = 0; k < slides.length; k++) {
                    if (/Residential\/Presentation1-5\.jpg$/.test($(slides[k]).find('img').attr('src'))) {
                        slides.splice(k, 0, residentialSlide22, residentialSlide23);
                        break;
                    }
                }
            }
        }

        if ($inner.parent().attr('id') === 'infrastructureCarousel') {
            var slide50Index = -1;
            var slide51Index = -1;

            for (var i = 0; i < slides.length; i++) {
                var source = $(slides[i]).find('img').attr('src');
                if (/Presentation1-50\.jpg$/.test(source)) {
                    slide50Index = i;
                } else if (/Presentation1-51\.jpg$/.test(source)) {
                    slide51Index = i;
                }
            }

            if (slide50Index !== -1 && slide51Index !== -1 && slide51Index !== slide50Index + 1) {
                var slide51 = slides.splice(slide51Index, 1)[0];
                if (slide51Index < slide50Index) {
                    slide50Index--;
                }
                slides.splice(slide50Index + 1, 0, slide51);
            }
        }

        var $slides = $(slides);
        $slides.removeClass('active');
        $inner.empty().append($slides);
        $inner.children('.carousel-item').first().addClass('active');
    });

    // Back to top button
    $(window).scroll(function () {
        if ($(this).scrollTop() > 300) {
            $('.back-to-top').fadeIn('slow');
        } else {
            $('.back-to-top').fadeOut('slow');
        }
    });
    $('.back-to-top').click(function () {
        $('html, body').animate({scrollTop: 0}, 1500, 'easeInOutExpo');
        return false;
    });


    // Facts counter
    $('[data-toggle="counter-up"]').counterUp({
        delay: 10,
        time: 2000
    });


    // Header carousel
    var $headerCarousel = $(".header-carousel");
    if ($headerCarousel.length > 0) {
        var $headerThumbnails = $(".header-carousel-thumbnails");

        $headerThumbnails.on("click", ".header-carousel-thumbnail", function () {
            $headerCarousel.trigger("to.owl.carousel", [
                Number($(this).attr("data-slide-to")),
                600
            ]);
        });

        $headerCarousel.on("initialized.owl.carousel changed.owl.carousel", function (event) {
            if (!event.relatedTarget || !event.item) {
                return;
            }

            var currentIndex = event.relatedTarget.relative(event.item.index);
            $headerThumbnails.find(".header-carousel-thumbnail")
                .removeClass("active")
                .attr("aria-pressed", "false")
                .eq(currentIndex)
                .addClass("active")
                .attr("aria-pressed", "true");
        });

        $headerCarousel.owlCarousel({
            autoplay: true,
            autoplayTimeout: 4500,
            smartSpeed: 1500,
            loop: true,
            nav: false,
            dots: false,
            items: 1
        });
    }

    // Date and time picker
    $('.date').datetimepicker({
        format: 'L'
    });
    $('.time').datetimepicker({
        format: 'LT'
    });
})(jQuery);

