FROM php:8.4-apache

WORKDIR /var/www/html

COPY dform/ ./

RUN printf '%s\n' \
    '<Directory /var/www/html>' \
    '    AllowOverride All' \
    '    Options -Indexes' \
    '</Directory>' \
    > /etc/apache2/conf-available/dform.conf \
    && a2enconf dform \
    && chown www-data:www-data /var/www/html/data \
    && chmod 750 /var/www/html/data

VOLUME ["/var/www/html/data"]

EXPOSE 80
