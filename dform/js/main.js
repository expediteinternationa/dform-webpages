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
        var carouselId = $inner.parent().attr('id');
        var firstSlideNumbers = {
            itParksCarousel: 24,
            educationalCarousel: 34,
            infrastructureCarousel: 43
        };
        var slideOrders = {
            educationalCarousel: [34, 42, 41, 37, 40, 38, 39, 36, 35],
            infrastructureCarousel: [43, 44, 45, 46, 47, 48, 49, 50, 51]
        };
        var firstSlideNumber = firstSlideNumbers[carouselId];
        var slideOrder = slideOrders[carouselId];

        slides.sort(function (first, second) {
            var firstMatch = $(first).find('img').attr('src').match(/Presentation(?:1-)?(\d+)\.[^.]+$/);
            var secondMatch = $(second).find('img').attr('src').match(/Presentation(?:1-)?(\d+)\.[^.]+$/);
            var firstNumber = firstMatch ? Number(firstMatch[1]) : 0;
            var secondNumber = secondMatch ? Number(secondMatch[1]) : 0;

            if (carouselId === 'residentialCarousel') {
                return firstNumber - secondNumber;
            }

            if (slideOrder) {
                return slideOrder.indexOf(firstNumber) - slideOrder.indexOf(secondNumber);
            }

            if (firstNumber === firstSlideNumber || secondNumber === firstSlideNumber) {
                return firstNumber === firstSlideNumber ? -1 : 1;
            }

            return secondNumber - firstNumber;
        });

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
    if ($.fn.counterUp && $('[data-toggle="counter-up"]').length > 0) {
        $('[data-toggle="counter-up"]').counterUp({
            delay: 10,
            time: 2000
        });
    }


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
    if ($.fn.datetimepicker) {
        $('.date').datetimepicker({
            format: 'L'
        });
        $('.time').datetimepicker({
            format: 'LT'
        });
    }
})(jQuery);

