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
            { id: 'team', href: 'team.html' },
            { id: 'appointment', href: 'appointment.html' }
        ];
        var activeHref = 'index.html';

        for (var i = 0; i < sections.length; i++) {
            var $section = $('#' + sections[i].id);
            if ($section.length > 0 && $section.offset().top <= scrollPosition) {
                activeHref = sections[i].href;
            }
        }

        $('.navbar-nav .nav-link, .navbar-nav .dropdown-item[href="team.html"], .sticky-top a.btn[href]').removeClass('active');
        $('.navbar-nav .nav-link, .navbar-nav .dropdown-item[href="team.html"], .sticky-top a.btn[href]').filter(function () {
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

