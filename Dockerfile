FROM php:8.4-apache

WORKDIR /var/www/html

# Copy PHP application
COPY dform/ ./

# Configure Apache and application permissions
RUN set -eux; \
    mkdir -p /var/www/html/data; \
    printf '%s\n' \
      '<Directory /var/www/html>' \
      '    AllowOverride All' \
      '    Options -Indexes' \
      '    Require all granted' \
      '</Directory>' \
      '<Directory /var/www/html/data>' \
      '    Require all denied' \
      '</Directory>' \
      > /etc/apache2/conf-available/dform.conf; \
    a2enconf dform; \
    chown -R www-data:www-data /var/www/html/data; \
    chmod 750 /var/www/html/data

EXPOSE 80
