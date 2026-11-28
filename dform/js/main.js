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
            { id: 'projects', href: 'project.html' }
        ];
        var activeHref = 'index.html';

        for (var i = 0; i < sections.length; i++) {
            var $section = $('#' + sections[i].id);
            if ($section.length > 0 && $section.offset().top <= scrollPosition) {
                activeHref = sections[i].href;
            }
        }

        $('.navbar-nav .nav-link').removeClass('active');
        $('.navbar-nav .nav-link').filter(function () {
            return this.pathname.split('/').pop().toLowerCase() === activeHref;
        }).addClass('active');
    };

    if (isHomePage) {
        $(window).scroll(updateIndexNav);
        $(window).resize(updateIndexNav);
        updateIndexNav();
    }

    var projectCategory = new URLSearchParams(window.location.search).get('projectCategory');
    if (/^[1-5]$/.test(projectCategory || '')) {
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


    // Include additional numbered carousel images until the sequence ends.
    var $headerCarousel = $(".header-carousel");
    if ($headerCarousel.length > 0) {
        var nextCarouselImage = $headerCarousel.children(".owl-carousel-item").length + 1;
        var loadNextCarouselImage = function () {
            var imagePath = "img/carousel-" + nextCarouselImage + ".jpg";
            var image = new Image();

            image.onload = function () {
                var $slide = $headerCarousel.children(".owl-carousel-item").first().clone();
                $slide.attr("data-dot", "<img src='" + imagePath + "'>");
                $slide.find("img.img-fluid").attr("src", imagePath);
                $headerCarousel.append($slide);
                nextCarouselImage++;
                loadNextCarouselImage();
            };

            image.onerror = function () {
                $headerCarousel.owlCarousel({
                    autoplay: true,
                    smartSpeed: 1500,
                    loop: true,
                    nav: false,
                    dots: true,
                    items: 1,
                    dotsData: true,
                });
            };

            image.src = imagePath;
        };

        loadNextCarouselImage();
    }

    // Date and time picker
    $('.date').datetimepicker({
        format: 'L'
    });
    $('.time').datetimepicker({
        format: 'LT'
    });
})(jQuery);

