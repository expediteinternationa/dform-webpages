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

    var formatProjectSlideNumber = function (number) {
        return number < 10 ? '0' + number : String(number);
    };

    var updateProjectSlideCount = function ($section, $carousel) {
        var $slides = $carousel.find('.carousel-item');
        var currentSlide = $slides.index($slides.filter('.active')) + 1;
        if (currentSlide < 1 || $slides.length === 0) {
            return;
        }

        var slideCount = formatProjectSlideNumber(currentSlide) + ' / ' + formatProjectSlideNumber($slides.length);
        $carousel.find('[data-project-slide-count]').text(slideCount);
        $section.find('[data-project-total-count]').text($slides.length);
    };

    var updateProjectDetails = function ($section, $button) {
        var $details = $section.find('.project-details');
        var fields = ['title', 'category', 'typology'];
        for (var fieldIndex = 0; fieldIndex < fields.length; fieldIndex++) {
            var field = fields[fieldIndex];
            $details.find('[data-project-field="' + field + '"]').text($button.attr('data-project-' + field));
        }

        var $carousel = $section.find($button.attr('data-bs-target')).find('.carousel').first();
        var categoryName = $button.find('h3').text().replace(/^\s*\d+\.\s*/, '').trim();
        $carousel.find('.carousel-item img').each(function (slideIndex) {
            this.alt = categoryName + ' presentation slide ' + formatProjectSlideNumber(slideIndex + 1);
        });
        updateProjectSlideCount($section, $carousel);
    };

    $('.project').each(function () {
        var $section = $(this);
        var $categoryButtons = $section.find('.nav [data-bs-toggle="pill"]');

        $section.find('.carousel').each(function () {
            var $carousel = $(this);
            $carousel.on('slid.bs.carousel', function () {
                updateProjectSlideCount($section, $carousel);
            });
        });

        $categoryButtons.on('shown.bs.tab', function (event) {
            updateProjectDetails($section, $(event.target));
        });

        var $activeButton = $categoryButtons.filter('.active').first();
        if ($activeButton.length > 0) {
            updateProjectDetails($section, $activeButton);
        }
    });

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


    // Header carousel
    var $headerCarousel = $(".header-carousel");
    if ($headerCarousel.length > 0) {
        $headerCarousel.owlCarousel({
            autoplay: true,
            smartSpeed: 1500,
            loop: true,
            nav: false,
            dots: true,
            items: 1,
            dotsData: true,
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

